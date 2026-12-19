// Room page helpers (§13.2, §13.3, §13.6): the code as typed, the invite link, error messages
// and the room reducer over the game page's.
import type { RoomSnapshotEvent } from '@palabreo/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/api';
import { copy } from '../../src/copy';
import { isRoomGone, roomErrorMessage } from '../../src/features/room/errors';
import { typedRoomCode } from '../../src/features/room/roomCode';
import { roomLink } from '../../src/features/room/roomLink';
import { initialRoomState, pageSnapshot, roomReducer } from '../../src/features/room/state';
import { juli, snapshot, T0 } from '../game/messages';

const players = [
  { id: '3f0c8b5e-2a4d-4c7e-9a1b-5d6e7f8a9b0c', name: 'Juli', isHost: true, online: true },
  { id: '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Tomi', isHost: false, online: false },
];

function roomSnapshot(overrides: Partial<RoomSnapshotEvent> = {}): RoomSnapshotEvent {
  const page = snapshot({ phase: 'idle', resumable: { level: 3 } });
  return {
    type: 'state.snapshot',
    serverNow: page.serverNow,
    phase: page.phase,
    connection: page.connection,
    round: page.round,
    levelEnd: page.levelEnd,
    gameOver: page.gameOver,
    ranking: page.ranking,
    resumable: page.resumable,
    players,
    ...overrides,
  };
}

describe('typedRoomCode', () => {
  it('uppercases, drops what is not a letter or digit and puts the dash after four', () => {
    expect(typedRoomCode('k7')).toBe('K7');
    expect(typedRoomCode('k7q2')).toBe('K7Q2');
    expect(typedRoomCode('k7q2m')).toBe('K7Q2-M');
    expect(typedRoomCode('k7 q2 - m9xd')).toBe('K7Q2-M9XD');
    expect(typedRoomCode('K7Q2-M9XDZZZ')).toBe('K7Q2-M9XD');
  });

  it('leaves a pasted link alone for parseRoomCode to read', () => {
    const link = 'https://palabreo.app/sala/K7Q2M9XD';
    expect(typedRoomCode(link)).toBe(link);
  });
});

describe('roomLink', () => {
  it('is the origin, /sala/ and the code without the dash (§13.2)', () => {
    expect(roomLink('K7Q2M9XD', { origin: 'https://palabreo.app' })).toBe(
      'https://palabreo.app/sala/K7Q2M9XD',
    );
  });
});

describe('room errors', () => {
  it('says why creating or joining failed, next to the field', () => {
    expect(roomErrorMessage(new ApiError(409, 'NAME_TAKEN'))).toBe(copy.room.name.taken);
    expect(roomErrorMessage(new ApiError(409, 'ROOM_FULL'))).toBe(copy.room.entry.full);
    expect(roomErrorMessage(new ApiError(400, 'INVALID_NAME'))).toBe(copy.room.name.invalid);
    expect(roomErrorMessage(new ApiError(429, 'RATE_LIMITED'))).toBe(copy.room.rateLimited);
    expect(roomErrorMessage(new ApiError(500, null))).toBe(copy.room.failed);
    expect(roomErrorMessage(new TypeError('Failed to fetch'))).toBe(copy.room.failed);
  });

  it('knows a gone room by its error code', () => {
    expect(isRoomGone(new ApiError(404, 'ROOM_NOT_FOUND'))).toBe(true);
    expect(isRoomGone(new ApiError(404, 'NOT_FOUND'))).toBe(false);
  });
});

describe('roomReducer', () => {
  it("turns the room snapshot into the page's: this device's sound, no players", () => {
    const page = pageSnapshot(roomSnapshot(), false);
    expect(page).toMatchObject({
      type: 'state.snapshot',
      soundEnabled: false,
      resumable: { level: 3 },
    });
    expect(page).not.toHaveProperty('players');
  });

  it('keeps the player list from the snapshot and from room.players', () => {
    const synced = roomReducer(initialRoomState, {
      type: 'message',
      message: roomSnapshot(),
      receivedAt: T0,
      soundEnabled: true,
    });
    expect(synced.players).toEqual(players);
    expect(synced.page.game.synced).toBe(true);
    expect(synced.page.game.soundEnabled).toBe(true);
    expect(synced.page.resumable).toEqual({ level: 3 });

    const updated = roomReducer(synced, {
      type: 'message',
      message: { type: 'room.players', players: [players[0]!] },
      receivedAt: T0,
      soundEnabled: true,
    });
    expect(updated.players).toEqual([players[0]]);
    expect(updated.page).toBe(synced.page);
  });

  it('passes the game events to the game page reducers (ranking included)', () => {
    const synced = roomReducer(initialRoomState, {
      type: 'message',
      message: roomSnapshot({ phase: 'playing' }),
      receivedAt: T0,
      soundEnabled: true,
    });
    const found = roomReducer(synced, {
      type: 'message',
      message: {
        type: 'word.found',
        slotIndex: 0,
        word: 'sol',
        player: juli,
        points: 3,
        isFullWord: false,
      },
      receivedAt: T0,
      soundEnabled: true,
    });
    expect(found.page.ranking).toEqual([{ player: juli, points: 3, words: 1 }]);
  });
});
