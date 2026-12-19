// The rooms' REST routes (§5.6, §13.2–§13.4). Who the browser is in a room travels in its room
// cookie, which the server sets and reads: the page never sees it.
import {
  createRoomResponseSchema,
  type RoomResponse,
  roomResponseSchema,
  settingsSchema,
} from '@palabreo/shared';
import { ApiError, apiJson } from '../../api';
import type { SettingsSource } from '../dashboard/useSettings';

/** Creates a room with the host's name; the host's cookie comes with the answer. */
export async function createRoom(name: string): Promise<string> {
  const { code } = await apiJson('/api/rooms', createRoomResponseSchema, {
    method: 'POST',
    body: { name },
  });
  return code;
}

/** The room, and who this browser is in it (`me: null` before joining). */
export function fetchRoom(code: string, signal?: AbortSignal): Promise<RoomResponse> {
  return apiJson(`/api/rooms/${code}`, roomResponseSchema, { signal });
}

export function joinRoom(code: string, name: string): Promise<RoomResponse> {
  return apiJson(`/api/rooms/${code}/players`, roomResponseSchema, {
    method: 'POST',
    body: { name },
  });
}

/**
 * The room's settings, for its host (§13.6): read with the room (only the host gets them) and
 * saved with `PATCH /api/rooms/:code/settings`, the same rules as the streamer's, without sound.
 */
export function roomSettings(code: string): SettingsSource {
  return {
    load: async (signal) => {
      const { settings } = await fetchRoom(code, signal);
      // Only the host's cookie gets the settings: without them this page lost its host cookie,
      // which the form reports as a 401 so the room page reads the room again.
      if (!settings) throw new ApiError(401, 'UNAUTHORIZED');
      return settings;
    },
    save: async (patch) => {
      try {
        return await apiJson(`/api/rooms/${code}/settings`, settingsSchema, {
          method: 'PATCH',
          body: patch,
        });
      } catch (error) {
        // Not the host anymore (a lost or replaced cookie): the same as a 401 for the form.
        if (error instanceof ApiError && error.status === 403) {
          throw new ApiError(401, 'UNAUTHORIZED');
        }
        throw error;
      }
    },
  };
}
