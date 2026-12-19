// Finding the live room a `:code` names (§13.7), shared by the REST routes and the room socket:
// an expired room is deleted when someone opens it, unless it's in use.
import { parseRoomCode } from '@palabreo/shared';
import type { Database } from '../db/client';
import { type Room, deleteRoom, findRoomByCode, touchRoom } from '../db/repositories/rooms';
import type { GameEngine } from '../engine';
import { isRoomExpired, isRoomInUse } from './expiry';
import type { RoomRegistry } from './registry';

export type RoomLookupOptions = {
  db: Database;
  registry: RoomRegistry;
  engine: Pick<GameEngine, 'getState' | 'release'>;
  now: () => number;
};

export type RoomLookup = {
  /**
   * The live room a `:code` names: null for a malformed code or an unknown room. An expired one
   * is deleted on the spot and is null too, unless it's in use: then it counts as active.
   */
  findLive: (param: string) => Promise<Room | null>;
  /** Forgets a deleted room's players and idle game. */
  forget: (roomId: string) => void;
};

export function createRoomLookup({ db, registry, engine, now }: RoomLookupOptions): RoomLookup {
  function forget(roomId: string): void {
    registry.release(roomId);
    engine.release(roomId);
  }

  async function findLive(param: string): Promise<Room | null> {
    const code = parseRoomCode(param);
    if (!code) return null;
    const room = await findRoomByCode(db, code);
    if (!room || !isRoomExpired(room, now())) return room;
    if (isRoomInUse(room.streamerId, registry, engine)) {
      const lastActiveAt = new Date(now());
      await touchRoom(db, room.streamerId, lastActiveAt);
      return { ...room, lastActiveAt };
    }
    await deleteRoom(db, room.streamerId);
    forget(room.streamerId);
    return null;
  }

  return { findLive, forget };
}
