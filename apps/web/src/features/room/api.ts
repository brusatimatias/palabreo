// The rooms' REST routes (§5.6, §13.2–§13.4). Who the browser is in a room travels in its room
// cookie, which the server sets and reads: the page never sees it.
import { createRoomResponseSchema, type RoomResponse, roomResponseSchema } from '@palabreo/shared';
import { apiJson } from '../../api';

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
