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
// - Boot (§12): `sweepOrphans` deletes the subscriptions a previous run left behind, with the app
//   access token; connects wait for it, so it never deletes one they reuse.
// - Kick drops the subscriptions of an app whose webhook keeps failing for over a day, and says
//   nothing (https://docs.kick.com/events/webhook-security): while channels are connected their
//   subscriptions are checked every SUBSCRIPTION_CHECK_MS, and a missing one forgets the channel
//   and reports `error`, so the channel lifecycle connects it again.
import type { ChatMessage, ConnectionStatus } from '@palabreo/shared';
import { KickApiError } from '../../auth/kick-oauth';
import { ChatAuthError, type ChatAdapter, type ConnectedChannel } from '../types';
import type { KickApi } from './api';
import type { KickAppTokenProvider } from './app-token';
import type { KickTokens } from './tokens';
import { type KickChatMessageEvent, toChatMessage } from './webhook';

/** How often the connected channels' subscriptions are checked (Kick drops them after a day). */
export const SUBSCRIPTION_CHECK_MS = 10 * 60_000;

/** Subscription ids per DELETE request, so the query string stays short. */
const UNSUBSCRIBE_BATCH = 50;

export type KickInterval = { cancel(): void };

export type KickChatAdapterOptions = {
  tokens: Pick<KickTokens, 'accessToken' | 'refresh'>;
  api: Pick<
    KickApi,
    'findChatSubscription' | 'listChatSubscriptions' | 'subscribeToChat' | 'unsubscribe'
  >;
  /** For the boot sweep and the subscription checks; without it neither runs. */
  appToken?: KickAppTokenProvider;
  /** Logged by the caller; never carries a token. */
  onError: (channelId: string, error: unknown) => void;
  every?: (callback: () => void, intervalMs: number) => KickInterval;
};

const defaultEvery = (callback: () => void, intervalMs: number): KickInterval => {
  const handle = setInterval(callback, intervalMs);
  handle.unref();
  return { cancel: () => clearInterval(handle) };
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
  private readonly statusHandlers: ((channelId: string, status: ConnectionStatus) => void)[] = [];
  /** The boot sweep, while it runs: connects wait for it. */
  private sweeping: Promise<unknown> | null = null;
  private checks: KickInterval | null = null;
  private checking = false;
  private readonly every: NonNullable<KickChatAdapterOptions['every']>;

  constructor(private readonly options: KickChatAdapterOptions) {
    this.every = options.every ?? defaultEvery;
  }

  onStatusChange(handler: (channelId: string, status: ConnectionStatus) => void): void {
    this.statusHandlers.push(handler);
  }

  /**
   * Deletes the chat subscriptions a previous run left behind (§12): run on boot, before any
   * channel connects, so every subscription of the app is an orphan except the ones connected
   * meanwhile. Resolves with how many were deleted; rejects when Kick fails (connects go on).
   */
  sweepOrphans(): Promise<number> {
    const { appToken } = this.options;
    if (!appToken) return Promise.resolve(0);
    const sweep = (async () => {
      const subscriptions = await this.withAppToken((token) =>
        this.options.api.listChatSubscriptions(token),
      );
      const inUse = new Set([...this.channels.values()].map((entry) => entry.subscriptionId));
      const orphans = subscriptions.map(({ id }) => id).filter((id) => !inUse.has(id));
      for (let start = 0; start < orphans.length; start += UNSUBSCRIBE_BATCH) {
        const batch = orphans.slice(start, start + UNSUBSCRIBE_BATCH);
        await this.withAppToken((token) => this.options.api.unsubscribe(token, batch));
      }
      return orphans.length;
    })();
    const settled = sweep.catch(() => undefined);
    this.sweeping = settled;
    void settled.then(() => {
      if (this.sweeping === settled) this.sweeping = null;
    });
    return sweep;
  }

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
      if (this.sweeping) await this.sweeping;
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
    this.startChecks();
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
    this.stopChecksIfIdle();
    if (entry) await this.unsubscribe(channelId, entry.subscriptionId);
  }

  /** Forgets every channel (server shutdown); the next run's boot sweep deletes them. */
  disconnectAll(): void {
    this.channels.clear();
    this.broadcasters.clear();
    this.stopChecksIfIdle();
  }

  /**
   * One check of the connected channels' subscriptions (§12): a channel whose subscription Kick
   * dropped is forgotten and reported as `error`. A failed lookup changes nothing.
   */
  async checkSubscriptions(): Promise<void> {
    if (!this.options.appToken || this.checking) return;
    this.checking = true;
    try {
      for (const [broadcasterId, entry] of [...this.channels]) {
        let ids: string[];
        try {
          const found = await this.withAppToken((token) =>
            this.options.api.listChatSubscriptions(token, broadcasterId),
          );
          ids = found.map(({ id }) => id);
        } catch (error) {
          this.options.onError(entry.channelId, error);
          continue;
        }
        // Disconnected or connected again during the lookup: nothing to judge.
        if (this.channels.get(broadcasterId) !== entry || ids.includes(entry.subscriptionId)) {
          continue;
        }
        this.channels.delete(broadcasterId);
        this.broadcasters.delete(entry.channelId);
        this.options.onError(entry.channelId, new Error('Kick dropped the chat subscription'));
        for (const handler of this.statusHandlers) handler(entry.channelId, 'error');
      }
    } finally {
      this.checking = false;
      this.stopChecksIfIdle();
    }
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

  private startChecks(): void {
    if (this.checks || !this.options.appToken) return;
    this.checks = this.every(() => void this.checkSubscriptions(), SUBSCRIPTION_CHECK_MS);
  }

  private stopChecksIfIdle(): void {
    if (this.channels.size > 0 || !this.checks) return;
    this.checks.cancel();
    this.checks = null;
  }

  /** Runs a Kick call with the app token; a 401 asks for a new one and retries once. */
  private async withAppToken<T>(call: (token: string) => Promise<T>): Promise<T> {
    const provider = this.options.appToken;
    if (!provider) throw new Error('No Kick app token');
    try {
      return await call(await provider.get());
    } catch (error) {
      if (!(error instanceof KickApiError) || error.status !== 401) throw error;
      provider.invalidate();
      return call(await provider.get());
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
