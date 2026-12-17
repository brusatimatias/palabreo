// Kick chat adapter (§5.1, §12): chat arrives through webhooks (POST /webhooks/kick), so a
// connected channel is just a `chat.message.sent` subscription plus an entry in memory that maps
// the broadcaster's Kick user id to our channel id.
//
// - connect: reuses the channel's existing subscription (a previous run may have left it; Kick
//   doesn't document what a duplicate does) or creates one with the streamer's token. A 401
//   refreshes the token and retries once; a 403 or a token that can't be renewed is ChatAuthError.
// - Webhook events: Kick signs every app's events with the same key, so a valid signature only
//   proves the event comes from Kick. The broadcaster must be one of the channels connected
//   here, or the event is dropped: that map is the access gate.
// - disconnect: forgets the channel at once and deletes the subscription (best effort).
//
// Orphan subscriptions after a crash are cleaned on boot in step 13 (§12).
import type { ChatMessage } from '@palabreo/shared';
import { KickApiError } from '../../auth/kick-oauth';
import { ChatAuthError, type ChatAdapter, type ConnectedChannel } from '../types';
import type { KickApi } from './api';
import type { KickTokens } from './tokens';
import { type KickChatMessageEvent, toChatMessage } from './webhook';

export type KickChatAdapterOptions = {
  tokens: Pick<KickTokens, 'accessToken' | 'refresh'>;
  api: Pick<KickApi, 'findChatSubscription' | 'subscribeToChat' | 'unsubscribe'>;
  /** Logged by the caller; never carries a token. */
  onError: (channelId: string, error: unknown) => void;
};

type KickChannel = { channelId: string; subscriptionId: string };

export class KickChatAdapter implements ChatAdapter {
  readonly platform = 'kick' as const;
  /** Connected channels by the broadcaster's Kick user id. */
  private readonly channels = new Map<string, KickChannel>();
  /** The broadcaster of each connected channel, by our channel id. */
  private readonly broadcasters = new Map<string, string>();
  /** Connects in flight; a disconnect meanwhile cancels them. */
  private readonly connecting = new Map<string, { cancelled: boolean }>();
  private readonly messageHandlers: ((message: ChatMessage) => void)[] = [];

  constructor(private readonly options: KickChatAdapterOptions) {}

  onMessage(handler: (message: ChatMessage) => void): void {
    this.messageHandlers.push(handler);
  }

  /**
   * Resolves once the chat is subscribed; rejects (ChatAuthError for credentials) otherwise.
   * ChatService never runs two connects of one channel at once (find-then-create isn't atomic).
   */
  async connect(channel: ConnectedChannel): Promise<void> {
    if (this.broadcasters.has(channel.channelId)) return;
    const attempt = { cancelled: false };
    this.connecting.set(channel.channelId, attempt);
    let subscriptionId: string;
    try {
      subscriptionId = await this.withToken(channel.channelId, async (token) => {
        const existing = await this.options.api.findChatSubscription(token, channel.platformUserId);
        return existing ?? (await this.options.api.subscribeToChat(token));
      });
    } finally {
      if (this.connecting.get(channel.channelId) === attempt) {
        this.connecting.delete(channel.channelId);
      }
    }
    if (attempt.cancelled) {
      // Disconnected while subscribing: don't route it, and don't leave the subscription behind.
      await this.unsubscribe(channel.channelId, subscriptionId);
      throw new Error('Channel disconnected while connecting');
    }
    this.channels.set(channel.platformUserId, { channelId: channel.channelId, subscriptionId });
    this.broadcasters.set(channel.channelId, channel.platformUserId);
  }

  async disconnect(channelId: string): Promise<void> {
    const pending = this.connecting.get(channelId);
    if (pending) pending.cancelled = true;
    const broadcasterId = this.broadcasters.get(channelId);
    if (broadcasterId === undefined) return;
    const entry = this.channels.get(broadcasterId);
    // Forget it first: from now on its events are dropped, whatever Kick answers.
    this.broadcasters.delete(channelId);
    this.channels.delete(broadcasterId);
    if (entry) await this.unsubscribe(channelId, entry.subscriptionId);
  }

  /** Forgets every channel (server shutdown); their subscriptions are reused on the next run. */
  disconnectAll(): void {
    this.channels.clear();
    this.broadcasters.clear();
  }

  isConnected(channelId: string): boolean {
    return this.broadcasters.has(channelId);
  }

  /** A verified `chat.message.sent` from the webhook route. */
  handleChatEvent(event: KickChatMessageEvent, receivedAt: number): void {
    const entry = this.channels.get(String(event.broadcaster.user_id));
    // Not one of our connected channels (another run's leftover subscription, or not ours).
    if (!entry) return;
    const message = toChatMessage(event, entry.channelId, receivedAt);
    if (message) for (const handler of this.messageHandlers) handler(message);
  }

  /**
   * Best effort, with the current token only: renewing it here would rotate the refresh token
   * just to clean up. A subscription left behind is reused on the next connect or cleaned on
   * boot (§12).
   */
  private async unsubscribe(channelId: string, subscriptionId: string): Promise<void> {
    try {
      const token = await this.options.tokens.accessToken(channelId);
      await this.options.api.unsubscribe(token, [subscriptionId]);
    } catch (error) {
      this.options.onError(channelId, error);
    }
  }

  /**
   * Runs a Kick call with the channel's token; a 401 refreshes it and retries once. Credentials
   * Kick keeps rejecting become ChatAuthError: only a new login fixes them.
   */
  private async withToken<T>(channelId: string, call: (token: string) => Promise<T>): Promise<T> {
    try {
      return await call(await this.options.tokens.accessToken(channelId));
    } catch (error) {
      if (!(error instanceof KickApiError)) throw error;
      // Kick answers 401 for an expired or revoked token; 403 is a missing scope
      // (`events:subscribe`), which only a new login grants.
      if (error.status === 403) throw new ChatAuthError(`Kick refused the ${error.endpoint} (403)`);
      if (error.status !== 401) throw error;
    }
    try {
      return await call(await this.options.tokens.refresh(channelId));
    } catch (error) {
      if (error instanceof KickApiError && (error.status === 401 || error.status === 403)) {
        throw new ChatAuthError(`Kick rejected the renewed token (${error.endpoint})`);
      }
      throw error;
    }
  }
}
