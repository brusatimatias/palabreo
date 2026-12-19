// Room expiry (§13.7): a room lives 24 h from its last activity.
import { ROOM_TTL_MS } from '@palabreo/shared';
import type { Room } from '../db/repositories/rooms';

export function isRoomExpired(room: Pick<Room, 'lastActiveAt'>, now: number): boolean {
  return room.lastActiveAt.getTime() + ROOM_TTL_MS <= now;
}
