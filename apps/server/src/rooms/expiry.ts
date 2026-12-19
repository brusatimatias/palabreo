// Room expiry (§13.7): a room lives 24 h from its last activity, and is deleted without timers
// or cron jobs (§12): when someone opens it expired, and in a sweep each time a room is created.
// A room in use (a game running or a page connected) is never expired nor deleted.
import { ROOM_TTL_MS } from '@palabreo/shared';
import type { Room } from '../db/repositories/rooms';
import { type GameEngine, isGameRunning } from '../engine';
import type { RoomRegistry } from './registry';

/** Expired rooms deleted per sweep, so creating a room stays quick. */
export const ROOM_SWEEP_LIMIT = 100;

export function isRoomExpired(room: Pick<Room, 'lastActiveAt'>, now: number): boolean {
  return room.lastActiveAt.getTime() + ROOM_TTL_MS <= now;
}

/** Whether the room has a game running or a page connected. */
export function isRoomInUse(
  roomId: string,
  registry: RoomRegistry,
  engine: Pick<GameEngine, 'getState'>,
): boolean {
  if (registry.isConnected(roomId)) return true;
  const state = engine.getState(roomId);
  return state !== undefined && isGameRunning(state);
}

/**
 * The rooms in memory that are in use: the sweep leaves them alone. It walks the registry
 * only, so a room's game must never run without its players in the registry: only the channel
 * lifecycle's teardown releases them, and it never runs while a game does.
 */
export function roomsInUse(registry: RoomRegistry, engine: Pick<GameEngine, 'getState'>): string[] {
  return registry.roomIds().filter((roomId) => isRoomInUse(roomId, registry, engine));
}
