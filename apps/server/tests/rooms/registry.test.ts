// Room players in memory (§13.3–§13.4).
import { ROOM_MAX_PLAYERS } from '@palabreo/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { RoomRegistry } from '../../src/rooms/registry';

const ROOM = 'room-1';

describe('RoomRegistry', () => {
  let registry: RoomRegistry;
  let ids: number;
  beforeEach(() => {
    ids = 0;
    registry = new RoomRegistry(() => `player-${++ids}`);
  });

  const join = (name: string, isHost = false) => registry.join(ROOM, { name, isHost });

  it('adds players offline, in the order they come in', () => {
    expect(join('Juli', true)).toEqual({
      ok: true,
      player: { id: 'player-1', name: 'Juli', isHost: true, online: false },
    });
    join('Tomi');
    expect(registry.players(ROOM).map((player) => player.name)).toEqual(['Juli', 'Tomi']);
    expect(registry.get(ROOM, 'player-2')?.name).toBe('Tomi');
  });

  it('refuses a name already in the room, without case or accents', () => {
    join('Juli');
    expect(join('JULÍ')).toEqual({ ok: false, reason: 'nameTaken' });
    expect(registry.join('room-2', { name: 'Juli', isHost: false }).ok).toBe(true);
  });

  it('caps a room at 20 players, host included', () => {
    for (let i = 0; i < ROOM_MAX_PLAYERS; i++) expect(join(`p${i}`).ok).toBe(true);
    expect(join('one more')).toEqual({ ok: false, reason: 'full' });
  });

  it('adds back a player from their cookie, keeping their name and role', () => {
    const restored = registry.restore({
      roomId: ROOM,
      playerId: 'cookie-player',
      name: 'Juli',
      isHost: true,
    });
    expect(restored).toEqual({ id: 'cookie-player', name: 'Juli', isHost: true, online: false });
    // Already there: the same player, not a copy.
    expect(
      registry.restore({ roomId: ROOM, playerId: 'cookie-player', name: 'X', isHost: false }),
    ).toBe(restored);
  });

  it('restores a cookie even when its name was taken or the room filled up meanwhile', () => {
    join('Juli');
    for (let i = 1; i < ROOM_MAX_PLAYERS; i++) join(`p${i}`);
    const restored = registry.restore({
      roomId: ROOM,
      playerId: 'old',
      name: 'juli',
      isHost: false,
    });
    expect(restored?.name).toBe('juli');
    expect(registry.players(ROOM)).toHaveLength(ROOM_MAX_PLAYERS + 1);
  });

  it('kicks guests out for good while the room is in memory, never the host', () => {
    join('Juli', true);
    join('Tomi');
    expect(registry.kick(ROOM, 'player-1')).toBe(false);
    expect(registry.kick(ROOM, 'player-2')).toBe(true);
    expect(registry.kick(ROOM, 'player-2')).toBe(false);
    expect(registry.players(ROOM).map((player) => player.name)).toEqual(['Juli']);
    expect(
      registry.restore({ roomId: ROOM, playerId: 'player-2', name: 'Tomi', isHost: false }),
    ).toBeNull();
    // A new name is a new player: among friends that's enough (§13.3).
    expect(join('Tomi 2').ok).toBe(true);
  });

  it('knows which rooms have a page connected', () => {
    join('Juli');
    registry.join('room-2', { name: 'Ana', isHost: true });
    expect(registry.roomIds()).toEqual([ROOM, 'room-2']);
    expect(registry.isConnected(ROOM)).toBe(false);
    registry.setOnline(ROOM, 'player-1', true);
    expect(registry.isConnected(ROOM)).toBe(true);
    expect(registry.players(ROOM)[0]?.online).toBe(true);
    registry.setOnline(ROOM, 'player-1', false);
    expect(registry.isConnected(ROOM)).toBe(false);
    expect(registry.isConnected('unknown')).toBe(false);
  });

  it('forgets a released room, kicks included', () => {
    join('Juli', true);
    join('Tomi');
    registry.kick(ROOM, 'player-2');
    registry.release(ROOM);
    expect(registry.players(ROOM)).toEqual([]);
    expect(registry.roomIds()).toEqual([]);
    expect(
      registry.restore({ roomId: ROOM, playerId: 'player-2', name: 'Tomi', isHost: false }),
    ).not.toBeNull();
  });
});
