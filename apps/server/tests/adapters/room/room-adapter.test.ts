// RoomAdapter (§5.1, §13.5): players' guesses as ChatMessages, through the chat service's limits.
import type { ChatMessage } from '@palabreo/shared';
import { describe, expect, it } from 'vitest';
import { ChatService } from '../../../src/adapters/chat-service';
import { USER_MESSAGES_PER_SECOND } from '../../../src/adapters/rate-limit';
import { RoomAdapter } from '../../../src/adapters/room/room-adapter';
import type { ConnectedChannel } from '../../../src/adapters/types';

const ROOM: ConnectedChannel = {
  channelId: 'room-1',
  platform: 'room',
  platformUserId: 'K7Q2M9XD',
  login: 'K7Q2M9XD',
};
const JULI = { id: 'player-1', name: 'Juli' };

describe('RoomAdapter', () => {
  it('turns a guess into a chat message from the player, by id', async () => {
    const adapter = new RoomAdapter(() => 1234);
    const received: ChatMessage[] = [];
    adapter.onMessage((message) => received.push(message));
    await adapter.connect(ROOM);

    expect(adapter.guess('room-1', JULI, 'camión')).toBe(true);
    expect(received).toEqual([
      {
        platform: 'room',
        channelId: 'room-1',
        userId: 'player-1',
        username: 'Juli',
        text: 'camión',
        receivedAt: 1234,
      },
    ]);
  });

  it('drops guesses while the room is not connected', async () => {
    const adapter = new RoomAdapter();
    const received: ChatMessage[] = [];
    adapter.onMessage((message) => received.push(message));

    expect(adapter.guess('room-1', JULI, 'sol')).toBe(false);
    await adapter.connect(ROOM);
    expect(adapter.isConnected('room-1')).toBe(true);
    await adapter.disconnect('room-1');
    expect(adapter.isConnected('room-1')).toBe(false);
    expect(adapter.guess('room-1', JULI, 'sol')).toBe(false);
    expect(received).toEqual([]);
  });

  it('connects through the chat service and gets the chat rate limits (§8)', async () => {
    const adapter = new RoomAdapter(() => 1000);
    const forwarded: ChatMessage[] = [];
    const statuses: string[] = [];
    const chat = new ChatService({
      adapters: [adapter],
      onMessage: (message) => forwarded.push(message),
      onStatus: (_channelId, status) => statuses.push(status),
      onError: () => {},
      now: () => 1000,
    });
    await chat.connect(ROOM);
    expect(statuses).toEqual(['connecting', 'connected']);

    for (let i = 0; i < USER_MESSAGES_PER_SECOND + 2; i++) adapter.guess('room-1', JULI, 'sol');
    adapter.guess('room-1', { id: 'player-2', name: 'Tomi' }, 'mar');
    expect(forwarded.filter((m) => m.userId === 'player-1')).toHaveLength(USER_MESSAGES_PER_SECOND);
    expect(forwarded.filter((m) => m.userId === 'player-2')).toHaveLength(1);
  });
});
