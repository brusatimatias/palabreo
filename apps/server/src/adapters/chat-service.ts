// Chat service: owns the adapters, connects channels, reports the link status to the hub and
// forwards messages to the engine through the rate limits (§5.1, §8). Messages are applied in
// memory only: no database access per chat message (§12).
import type { ChatMessage, ConnectionStatus, Platform } from '@palabreo/shared';
import { ChatRateLimiter } from './rate-limit';
import type { ChatAdapter, ConnectedChannel } from './types';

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
  private readonly options: ChatServiceOptions;
  private readonly now: () => number;

  constructor(options: ChatServiceOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
    for (const adapter of options.adapters) {
      this.adapters.set(adapter.platform, adapter);
      adapter.onMessage((message) => this.receive(message));
      adapter.onStatusChange?.((channelId, status) => {
        if (status !== 'connected') this.connected.delete(channelId);
        options.onStatus(channelId, status);
      });
    }
  }

  isConnected(channelId: string): boolean {
    return this.connected.has(channelId);
  }

  /** Starts listening to a channel's chat; a no-op when it already is. */
  async connect(channel: ConnectedChannel): Promise<void> {
    if (this.connected.has(channel.channelId)) return;
    this.options.onStatus(channel.channelId, 'connecting');
    try {
      const adapter = this.adapters.get(channel.platform);
      if (!adapter) throw new Error(`No chat adapter for ${channel.platform}`);
      await adapter.connect(channel);
      this.connected.add(channel.channelId);
      this.options.onStatus(channel.channelId, 'connected');
    } catch (error) {
      this.options.onStatus(channel.channelId, 'error');
      this.options.onError(channel.channelId, error);
    }
  }

  async disconnect(channelId: string, platform: Platform): Promise<void> {
    this.connected.delete(channelId);
    await this.adapters.get(platform)?.disconnect(channelId);
    this.options.onStatus(channelId, 'disconnected');
  }

  private receive(message: ChatMessage): void {
    if (!this.limiter.allow(message.channelId, message.userId, this.now())) return;
    this.options.onMessage(message);
  }
}
