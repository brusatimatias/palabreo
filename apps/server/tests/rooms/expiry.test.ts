// Room expiry (§13.7): 24 h from the last activity; rooms in use are never expired.
import { ROOM_TTL_MS } from '@palabreo/shared';
import { describe, expect, it } from 'vitest';
import type { GameState } from '../../src/engine';
import { isRoomExpired, isRoomInUse, roomsInUse } from '../../src/rooms/expiry';
import { RoomRegistry } from '../../src/rooms/registry';

const NOW = Date.parse('2026-12-19T12:00:00Z');

const engineWith = (states: Record<string, Partial<GameState>>) => ({
  getState: (channelId: string) => states[channelId] as GameState | undefined,
});

describe('isRoomExpired', () => {
  it('expires 24 h after the last activity', () => {
    const lastActiveAt = new Date(NOW - ROOM_TTL_MS);
    expect(isRoomExpired({ lastActiveAt }, NOW - 1)).toBe(false);
    expect(isRoomExpired({ lastActiveAt }, NOW)).toBe(true);
  });
});

describe('rooms in use', () => {
  it('counts a connected page or a running game, not idle players or a finished game', () => {
    const registry = new RoomRegistry(() => 'host');
    for (const room of ['connected', 'playing', 'over', 'idle']) {
      registry.join(room, { name: 'Juli', isHost: true });
    }
    registry.setOnline('connected', 'host', true);
    const engine = engineWith({ playing: { phase: 'playing' }, over: { phase: 'gameOver' } });

    expect(isRoomInUse('connected', registry, engine)).toBe(true);
    expect(isRoomInUse('playing', registry, engine)).toBe(true);
    expect(isRoomInUse('over', registry, engine)).toBe(false);
    expect(isRoomInUse('idle', registry, engine)).toBe(false);
    expect(roomsInUse(registry, engine)).toEqual(['connected', 'playing']);
  });
});
