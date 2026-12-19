import { NAME_TAKEN_ERROR, ROOM_FULL_ERROR, ROOM_NOT_FOUND_ERROR } from '@palabreo/shared';
import { ApiError } from '../../api';
import { copy } from '../../copy';

/** Whether a failed room request means the room doesn't exist or expired (§13.7). */
export function isRoomGone(error: unknown): boolean {
  return error instanceof ApiError && error.code === ROOM_NOT_FOUND_ERROR;
}

/** What to show next to the name field after creating or joining failed (§13.3). */
export function roomErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return copy.room.failed;
  if (error.code === NAME_TAKEN_ERROR) return copy.room.name.taken;
  if (error.code === ROOM_FULL_ERROR) return copy.room.entry.full;
  if (error.code === 'INVALID_NAME') return copy.room.name.invalid;
  if (error.status === 429) return copy.room.rateLimited;
  return copy.room.failed;
}
