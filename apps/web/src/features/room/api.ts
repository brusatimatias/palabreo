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
      // Only a host is shown the settings; anyone else reading them is refused like the PATCH.
      if (!settings) throw new ApiError(403, 'NOT_ROOM_HOST');
      return settings;
    },
    save: (patch) =>
      apiJson(`/api/rooms/${code}/settings`, settingsSchema, { method: 'PATCH', body: patch }),
  };
}
