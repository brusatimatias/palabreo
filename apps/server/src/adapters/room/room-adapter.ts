// Room adapter (§5.1, §13.5): a room has no external chat. Its players' guesses arrive over the
// room socket and enter the engine as ChatMessages, through the chat service and its rate limits
// (§8), like any chat message. Connecting and disconnecting only mark the room as listening.
import type { ChatMessage } from '@palabreo/shared';
import type { ChatAdapter, ConnectedChannel } from '../types';

/** Who sent a guess: the player as the room cookie identifies them. */
export type RoomGuessAuthor = { id: string; name: string };

export class RoomAdapter implements ChatAdapter {
  readonly platform = 'room' as const;
  private readonly rooms = new Set<string>();
  private readonly handlers: ((message: ChatMessage) => void)[] = [];

  constructor(private readonly now: () => number = Date.now) {}

  connect(channel: ConnectedChannel): Promise<void> {
    this.rooms.add(channel.channelId);
    return Promise.resolve();
  }

  disconnect(channelId: string): Promise<void> {
    this.rooms.delete(channelId);
    return Promise.resolve();
  }

  onMessage(handler: (message: ChatMessage) => void): void {
    this.handlers.push(handler);
  }

  isConnected(roomId: string): boolean {
    return this.rooms.has(roomId);
  }

  /**
   * A player's guess. The player id is the user id, so locks and the ranking follow the player
   * and not the name. Dropped while the room isn't connected, as a platform's chat would be
   * before its subscription: says whether it went through.
   */
  guess(roomId: string, author: RoomGuessAuthor, text: string): boolean {
    if (!this.rooms.has(roomId)) return false;
    const message: ChatMessage = {
      platform: 'room',
      channelId: roomId,
      userId: author.id,
      username: author.name,
      text,
      receivedAt: this.now(),
    };
    for (const handler of this.handlers) handler(message);
    return true;
  }
}
