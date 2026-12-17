// Dev chat adapter (§5.1, §7.9 "Simulador de chat"): messages typed in the dashboard's simulator
// as fictitious users, so the game is playable end to end without Twitch or Kick.
import type { ChatMessage } from '@palabreo/shared';
import type { ChatAdapter, ConnectedChannel } from '../types';

export type SimulatedMessage = { username: string; text: string };

export class DevChatAdapter implements ChatAdapter {
  readonly platform = 'dev' as const;
  private readonly channels = new Set<string>();
  private readonly handlers: ((message: ChatMessage) => void)[] = [];

  constructor(private readonly now: () => number = Date.now) {}

  connect(channel: ConnectedChannel): Promise<void> {
    this.channels.add(channel.channelId);
    return Promise.resolve();
  }

  disconnect(channelId: string): Promise<void> {
    this.channels.delete(channelId);
    return Promise.resolve();
  }

  onMessage(handler: (message: ChatMessage) => void): void {
    this.handlers.push(handler);
  }

  isConnected(channelId: string): boolean {
    return this.channels.has(channelId);
  }

  /**
   * A message from the simulator. The fictitious user's id comes from its name, so the same
   * name is the same player (for locks and the ranking).
   */
  simulate(channelId: string, { username, text }: SimulatedMessage): void {
    if (!this.channels.has(channelId)) throw new Error(`Dev channel ${channelId} is not connected`);
    // Lowercased for identity only (Ana and ana are one player), not for comparing words,
    // which always goes through normalize() (§6.5).
    const message: ChatMessage = {
      platform: 'dev',
      channelId,
      userId: `dev:${username.toLocaleLowerCase('es')}`,
      username,
      text,
      receivedAt: this.now(),
    };
    for (const handler of this.handlers) handler(message);
  }
}
