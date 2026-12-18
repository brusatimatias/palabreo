// Chat service: owns the adapters, connects channels, reports the link status to the hub and
// forwards messages to the engine through the rate limits (§5.1, §8). Messages are applied in
// memory only: no database access per chat message (§12).
import type { ChatMessage, ConnectionStatus, Platform } from '@palabreo/shared';
import { ChatRateLimiter } from './rate-limit';
import { type ChatAdapter, ChatAuthError, type ConnectedChannel } from './types';

export type ChatServiceOptions = {
  adapters: ChatAdapter[];
  onMessage: (message: ChatMessage) => void;
  onStatus: (channelId: string, status: ConnectionStatus) => void;
  onError: (channelId: string, error: unknown) => void;
  now?: () => number;
};

export class ChatService {
  private readonly adapters = new Map<Platform, ChatAdapter>();
  private readonly limiter = new ChatRateLimiter();
  private readonly connected = new Set<string>();
  /** Channels whose adapter is reconnecting on its own: a new connect must not report them up. */
  private readonly recovering = new Set<string>();
  /** Connects in flight: a second dashboard opening meanwhile waits for the same one. */
  private readonly connecting = new Map<string, Promise<void>>();
  private readonly options: ChatServiceOptions;
  private readonly now: () => number;

  constructor(options: ChatServiceOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
    for (const adapter of options.adapters) {
      this.adapters.set(adapter.platform, adapter);
      adapter.onMessage((message) => this.receive(message));
      adapter.onStatusChange?.((channelId, status) => {
        this.connected.delete(channelId);
        this.recovering.delete(channelId);
        if (status === 'connected') this.connected.add(channelId);
        if (status === 'connecting') this.recovering.add(channelId);
        options.onStatus(channelId, status);
      });
    }
  }

  isConnected(channelId: string): boolean {
    return this.connected.has(channelId);
  }

  /**
   * Starts listening to a channel's chat; a no-op when it already is, and concurrent calls
   * share one connection (no duplicate platform subscriptions).
   */
  connect(channel: ConnectedChannel): Promise<void> {
    if (this.connected.has(channel.channelId) || this.recovering.has(channel.channelId)) {
      return Promise.resolve();
    }
    const inFlight = this.connecting.get(channel.channelId);
    if (inFlight) return inFlight;
    const attempt = this.open(channel).finally(() => this.connecting.delete(channel.channelId));
    this.connecting.set(channel.channelId, attempt);
    return attempt;
  }

  private async open(channel: ConnectedChannel): Promise<void> {
    this.options.onStatus(channel.channelId, 'connecting');
    try {
      const adapter = this.adapters.get(channel.platform);
      if (!adapter) throw new Error(`No chat adapter for ${channel.platform}`);
      await adapter.connect(channel);
      this.connected.add(channel.channelId);
      this.options.onStatus(channel.channelId, 'connected');
    } catch (error) {
      const auth = error instanceof ChatAuthError;
      this.options.onStatus(channel.channelId, auth ? 'authError' : 'error');
      this.options.onError(channel.channelId, error);
    }
  }

  async disconnect(channelId: string, platform: Platform): Promise<void> {
    this.connected.delete(channelId);
    this.recovering.delete(channelId);
    await this.adapters.get(platform)?.disconnect(channelId);
    // A connect in flight (a retry) settles first, cancelled by the adapter: its own status
    // (`error`, or a late `connected`) must not outlive this one in the hub.
    await this.connecting.get(channelId);
    this.connected.delete(channelId);
    this.recovering.delete(channelId);
    this.options.onStatus(channelId, 'disconnected');
  }

  private receive(message: ChatMessage): void {
    if (!this.limiter.allow(message.channelId, message.userId, this.now())) return;
    try {
      this.options.onMessage(message);
    } catch (error) {
      // A failure must never reach the adapter's loop (EventSub socket, Kick webhook).
      this.options.onError(message.channelId, error);
    }
  }
}
