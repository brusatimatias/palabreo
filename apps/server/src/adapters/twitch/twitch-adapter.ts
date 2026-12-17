// Twitch chat adapter (§5.1): one EventSub WebSocket session per connected channel, because
// Twitch doesn't let a session hold subscriptions created with different users' tokens.
//
// Per channel:
// 1. Validate the streamer's token (Twitch requires it at startup and hourly: TwitchTokens).
// 2. Open the socket; on `session_welcome`, subscribe to `channel.chat.message` within Twitch's
//    10 s deadline (we do it at once). A 401 refreshes the token and retries once.
// 3. Every message resets a keepalive watchdog; silence past the keepalive window means a dead
//    connection: reconnect and subscribe again (events in between are lost, Twitch doesn't
//    replay them).
// 4. `session_reconnect`: open the given URL, keep the old socket until the new one says
//    welcome (subscriptions carry over), then close the old one.
// 5. A revocation or a token that can't be renewed ends the channel's session with `authError`
//    (only a new login fixes it); any other loss reconnects with backoff (1 s → 30 s).
import type { ChatMessage, ConnectionStatus } from '@palabreo/shared';
import { TwitchApiError } from '../../auth/twitch-oauth';
import { ChatAuthError, type ChatAdapter, type ConnectedChannel } from '../types';
import {
  EVENTSUB_URL,
  isAuthRevocation,
  KEEPALIVE_TIMEOUT_SECONDS,
  parseEventSubMessage,
  toChatMessage,
} from './eventsub';
import type { HelixClient } from './helix';
import type { TwitchTokens } from './tokens';

/** The part of a WebSocket the adapter uses (the global one in Node ≥ 22, a fake in tests). */
export type EventSubSocket = {
  close(code?: number, reason?: string): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onerror: ((event: unknown) => void) | null;
};

/** Extra wait past the keepalive window before a silent connection counts as dead. */
export const KEEPALIVE_GRACE_MS = 5_000;
/** How long a new socket may take to connect and say welcome before it counts as failed. */
export const WELCOME_TIMEOUT_MS = 15_000;
export const RECONNECT_BASE_MS = 1_000;
export const RECONNECT_MAX_MS = 30_000;
/** Recent notification ids kept to drop the occasional duplicate delivery. */
const SEEN_MESSAGES_MAX = 200;

export function reconnectDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** attempt);
  return Math.round(Math.min(RECONNECT_MAX_MS, base * (0.8 + 0.4 * random())));
}

export type TwitchChatAdapterOptions = {
  tokens: Pick<TwitchTokens, 'accessToken' | 'refresh' | 'validate' | 'watch' | 'unwatch'>;
  helix: Pick<HelixClient, 'subscribeToChat'>;
  /** Logged by the caller; never carries a token. */
  onError: (channelId: string, error: unknown) => void;
  createSocket?: (url: string) => EventSubSocket;
  now?: () => number;
  random?: () => number;
};

type ChannelSession = {
  channel: ConnectedChannel;
  /** The socket whose messages count; a reconnect's new socket replaces it on welcome. */
  socket: EventSubSocket | null;
  /** Sockets still waiting for their welcome, each with how to abandon it (close and reject). */
  pending: Map<EventSubSocket, (reason: Error) => void>;
  watchdog: ReturnType<typeof setTimeout> | null;
  /** Twitch's keepalive window for the current socket, from its welcome. */
  keepaliveMs: number;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  attempt: number;
  /** Set when the channel is disconnected or failed: nothing may reopen it. */
  ended: boolean;
  seen: string[];
};

export class TwitchChatAdapter implements ChatAdapter {
  readonly platform = 'twitch' as const;
  private readonly sessions = new Map<string, ChannelSession>();
  private readonly messageHandlers: ((message: ChatMessage) => void)[] = [];
  private readonly statusHandlers: ((channelId: string, status: ConnectionStatus) => void)[] = [];
  private readonly createSocket: (url: string) => EventSubSocket;
  private readonly now: () => number;
  private readonly random: () => number;

  constructor(private readonly options: TwitchChatAdapterOptions) {
    this.createSocket =
      options.createSocket ?? ((url) => new WebSocket(url) as unknown as EventSubSocket);
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
  }

  onMessage(handler: (message: ChatMessage) => void): void {
    this.messageHandlers.push(handler);
  }

  onStatusChange(handler: (channelId: string, status: ConnectionStatus) => void): void {
    this.statusHandlers.push(handler);
  }

  /** Resolves once the chat is subscribed; rejects (ChatAuthError for credentials) otherwise. */
  async connect(channel: ConnectedChannel): Promise<void> {
    if (this.sessions.has(channel.channelId)) return;
    const session: ChannelSession = {
      channel,
      socket: null,
      pending: new Map(),
      watchdog: null,
      keepaliveMs: KEEPALIVE_TIMEOUT_SECONDS * 1000,
      reconnectTimer: null,
      attempt: 0,
      ended: false,
      seen: [],
    };
    this.sessions.set(channel.channelId, session);
    try {
      await this.options.tokens.validate(channel.channelId);
      await this.openSession(session, EVENTSUB_URL, true);
      // Disconnected while connecting: nothing to watch, and not connected.
      if (session.ended) throw new Error('Channel disconnected while connecting');
    } catch (error) {
      this.end(session);
      throw error;
    }
    this.options.tokens.watch(channel.channelId, (error) => this.fail(session, error));
  }

  disconnect(channelId: string): Promise<void> {
    const session = this.sessions.get(channelId);
    if (session) this.end(session);
    return Promise.resolve();
  }

  /** Closes every channel's session (server shutdown). */
  disconnectAll(): void {
    for (const session of [...this.sessions.values()]) this.end(session);
  }

  /** Channels with a live (or reconnecting) session. */
  isConnected(channelId: string): boolean {
    return this.sessions.has(channelId);
  }

  // ---------------------------------------------------------------------------------------------

  /**
   * Opens a socket and waits for its welcome (and, with `subscribe`, the chat subscription).
   * The new socket becomes the session's on welcome; the previous one is closed then.
   */
  private openSession(session: ChannelSession, url: string, subscribe: boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      if (session.ended) {
        reject(new Error('Channel disconnected'));
        return;
      }
      const socket = this.createSocket(url);
      let welcomed = false;
      const abandon = (reason: Error) => {
        clearTimeout(deadline);
        session.pending.delete(socket);
        socket.onmessage = null;
        socket.onclose = null;
        socket.close(1000, 'abandoned');
        reject(reason);
      };
      // A connection that never says welcome (stalled TLS, silent server) must not hang.
      const deadline = setTimeout(
        () => abandon(new Error('EventSub socket got no welcome in time')),
        WELCOME_TIMEOUT_MS,
      );
      session.pending.set(socket, abandon);

      socket.onmessage = (event) => {
        if (session.ended) return;
        const message = parseEventSubMessage(event.data);
        if (!message) return;

        if (!welcomed) {
          if (message.message_type !== 'session_welcome') return;
          welcomed = true;
          clearTimeout(deadline);
          session.pending.delete(socket);
          const { id, keepalive_timeout_seconds } = message.payload.session;
          this.adopt(session, socket, keepalive_timeout_seconds ?? KEEPALIVE_TIMEOUT_SECONDS);
          if (!subscribe) {
            resolve();
            return;
          }
          this.subscribe(session, id).then(resolve, (error: unknown) => {
            if (session.socket === socket) this.detach(session);
            socket.close(1000, 'subscription failed');
            reject(error instanceof Error ? error : new Error(String(error)));
          });
          return;
        }
        if (session.socket === socket) this.handle(session, message);
      };

      socket.onclose = (event) => {
        if (!welcomed) {
          clearTimeout(deadline);
          session.pending.delete(socket);
          reject(new Error(`EventSub socket closed before welcome (${event.code})`));
          return;
        }
        // Only the current socket's loss matters; a replaced one closing is expected.
        if (session.socket !== socket || session.ended) return;
        this.detach(session);
        this.scheduleReconnect(session);
      };

      // An error is always followed by a close event, which does the work.
      socket.onerror = () => undefined;
      socket.onopen = null;
    });
  }

  /** Makes `socket` the session's, closing the one it replaces, and arms the watchdog. */
  private adopt(session: ChannelSession, socket: EventSubSocket, keepaliveSeconds: number): void {
    const previous = session.socket;
    session.socket = socket;
    session.keepaliveMs = keepaliveSeconds * 1000;
    this.resetWatchdog(session);
    if (previous && previous !== socket) {
      previous.onmessage = null;
      previous.onclose = null;
      previous.close(1000, 'replaced by reconnect');
    }
  }

  private async subscribe(session: ChannelSession, sessionId: string): Promise<void> {
    const { channelId, platformUserId } = session.channel;
    const request = { sessionId, broadcasterId: platformUserId };
    try {
      await this.options.helix.subscribeToChat(
        await this.options.tokens.accessToken(channelId),
        request,
      );
    } catch (error) {
      if (error instanceof TwitchApiError && error.status === 403) {
        // The token lacks the scope or isn't the broadcaster's: only a new login fixes it.
        throw new ChatAuthError('Twitch refused the chat subscription (403)');
      }
      if (!(error instanceof TwitchApiError) || error.status !== 401) throw error;
      // The token was rejected before its expiry (revoked password change, clock): renew once.
      try {
        await this.options.helix.subscribeToChat(
          await this.options.tokens.refresh(channelId),
          request,
        );
      } catch (retryError) {
        if (
          retryError instanceof TwitchApiError &&
          (retryError.status === 401 || retryError.status === 403)
        ) {
          throw new ChatAuthError('Twitch rejected the renewed token');
        }
        throw retryError;
      }
    }
  }

  private handle(
    session: ChannelSession,
    message: NonNullable<ReturnType<typeof parseEventSubMessage>>,
  ): void {
    this.resetWatchdog(session);
    switch (message.message_type) {
      case 'session_keepalive':
      case 'session_welcome':
        return;
      case 'session_reconnect': {
        const url = message.payload.session.reconnect_url;
        // One move at a time: a second request while the first is pending is ignored.
        if (!url || session.pending.size > 0) return;
        // Subscriptions carry over to the new URL: no subscribe; on failure, start over.
        this.openSession(session, url, false).catch((error: unknown) => {
          // Ended, or abandoned because a reconnect from scratch is already under way.
          if (session.ended || session.reconnectTimer) return;
          this.options.onError(session.channel.channelId, error);
          this.detach(session)?.close(1000, 'reconnect failed');
          this.scheduleReconnect(session);
        });
        return;
      }
      case 'notification': {
        if (this.seenBefore(session, message.metadata.message_id)) return;
        const chat = toChatMessage(message.payload.event, session.channel.channelId, this.now());
        if (chat) for (const handler of this.messageHandlers) handler(chat);
        return;
      }
      case 'revocation': {
        const { status } = message.payload.subscription;
        this.fail(
          session,
          isAuthRevocation(status)
            ? new ChatAuthError(`Twitch revoked the chat subscription (${status})`)
            : new Error(`Twitch revoked the chat subscription (${status})`),
        );
        return;
      }
    }
  }

  private seenBefore(session: ChannelSession, messageId: string): boolean {
    if (session.seen.includes(messageId)) return true;
    session.seen.push(messageId);
    if (session.seen.length > SEEN_MESSAGES_MAX) session.seen.shift();
    return false;
  }

  private resetWatchdog(session: ChannelSession): void {
    if (session.watchdog) clearTimeout(session.watchdog);
    session.watchdog = setTimeout(() => {
      if (session.ended) return;
      // Silent past the keepalive window: the connection is dead even if no close came.
      this.detach(session)?.close(1000, 'keepalive timeout');
      this.scheduleReconnect(session);
    }, session.keepaliveMs + KEEPALIVE_GRACE_MS);
  }

  private scheduleReconnect(session: ChannelSession): void {
    if (session.ended || session.reconnectTimer) return;
    // Starting over: a `session_reconnect` socket still waiting must not be adopted later
    // (without its subscription, if the old session is gone, it would never get chat).
    this.abandonPending(session);
    this.emitStatus(session.channel.channelId, 'connecting');
    const delay = reconnectDelay(session.attempt, this.random);
    session.attempt += 1;
    session.reconnectTimer = setTimeout(() => {
      session.reconnectTimer = null;
      if (session.ended) return;
      this.openSession(session, EVENTSUB_URL, true).then(
        () => {
          session.attempt = 0;
          this.emitStatus(session.channel.channelId, 'connected');
        },
        (error: unknown) => {
          if (session.ended) return;
          if (error instanceof ChatAuthError) {
            this.fail(session, error);
            return;
          }
          this.options.onError(session.channel.channelId, error);
          this.scheduleReconnect(session);
        },
      );
    }, delay);
  }

  /** Ends the channel's session for good and reports why. */
  private fail(session: ChannelSession, error: Error): void {
    if (session.ended) return;
    this.end(session);
    this.options.onError(session.channel.channelId, error);
    this.emitStatus(
      session.channel.channelId,
      error instanceof ChatAuthError ? 'authError' : 'error',
    );
  }

  /** Stops everything of a channel: socket, timers, hourly validation. */
  private end(session: ChannelSession): void {
    session.ended = true;
    if (session.reconnectTimer) clearTimeout(session.reconnectTimer);
    session.reconnectTimer = null;
    this.abandonPending(session);
    this.detach(session)?.close(1000, 'channel disconnected');
    this.options.tokens.unwatch(session.channel.channelId);
    if (this.sessions.get(session.channel.channelId) === session) {
      this.sessions.delete(session.channel.channelId);
    }
  }

  private abandonPending(session: ChannelSession): void {
    for (const abandon of [...session.pending.values()]) abandon(new Error('Socket abandoned'));
  }

  /** Forgets the session's socket and watchdog; returns the socket so the caller can close it. */
  private detach(session: ChannelSession): EventSubSocket | null {
    if (session.watchdog) clearTimeout(session.watchdog);
    session.watchdog = null;
    const { socket } = session;
    if (socket) {
      socket.onmessage = null;
      socket.onclose = null;
    }
    session.socket = null;
    return socket;
  }

  private emitStatus(channelId: string, status: ConnectionStatus): void {
    for (const handler of this.statusHandlers) handler(channelId, status);
  }
}
