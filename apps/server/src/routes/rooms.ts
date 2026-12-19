// Online rooms' REST routes (§5.6, §13.2–§13.4): create a room, read it, join it and change its
// settings. Who a browser is in a room comes only from its room cookie; players live in memory.
import {
  NAME_TAKEN_ERROR,
  ROOM_FULL_ERROR,
  ROOM_NOT_FOUND_ERROR,
  ROOM_TTL_MS,
  type CreateRoomResponse,
  type RoomPlayer,
  type RoomResponse,
  generateRoomCode,
  parseRoomCode,
  roomNameRequestSchema,
  roomSettingsPatchSchema,
} from '@palabreo/shared';
import type { FastifyPluginCallback, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { RoomCookies, RoomIdentity } from '../auth/room-cookie';
import type { Database } from '../db/client';
import {
  type Room,
  createRoom,
  deleteExpiredRooms,
  deleteRoom,
  findRoomByCode,
  touchRoom,
} from '../db/repositories/rooms';
import { getSettings, updateSettings } from '../db/repositories/settings';
import type { GameEngine } from '../engine';
import type { RateLimitHook } from '../http/rate-limit';
import { ROOM_SWEEP_LIMIT, isRoomExpired, isRoomInUse, roomsInUse } from '../rooms/expiry';
import type { RegisteredPlayer, RoomRegistry } from '../rooms/registry';
import { settingsLockedByGame, settingsLockedError } from './settings';

export type RoomRoutesOptions = {
  db: Database;
  registry: RoomRegistry;
  cookies: RoomCookies;
  engine: Pick<GameEngine, 'getState' | 'updateSettings' | 'release'>;
  rateLimits: { create: RateLimitHook; join: RateLimitHook };
  randomBytes: (size: number) => Uint8Array;
  now: () => number;
};

/** Codes drawn before giving up: with 40 random bits a clash is already very unlikely. */
const MAX_CODE_ATTEMPTS = 5;

type CodeParams = { code: string };

function toRoomPlayer({ id, name, isHost }: RegisteredPlayer): RoomPlayer {
  return { id, name, isHost };
}

export const roomRoutes: FastifyPluginCallback<RoomRoutesOptions> = (app, options, done) => {
  const { db, registry, cookies, engine, rateLimits, randomBytes, now } = options;

  function invalidName(reply: FastifyReply, error: z.ZodError) {
    return reply.code(400).send({ error: 'INVALID_NAME', message: z.prettifyError(error) });
  }

  function notFound(reply: FastifyReply) {
    return reply.code(404).send({ error: ROOM_NOT_FOUND_ERROR });
  }

  /** Forgets a deleted room's players and idle game. */
  function forget(roomId: string): void {
    registry.release(roomId);
    engine.release(roomId);
  }

  /**
   * The live room a `:code` names: null for a malformed code or an unknown room. An expired one
   * is deleted on the spot and is null too (§13.7), unless it's in use: then it counts as active.
   */
  async function findLiveRoom(param: string): Promise<Room | null> {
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

  /**
   * Deletes the oldest expired rooms not in use (§13.7). A failure doesn't fail the request.
   * The rooms in use are read before the DELETE runs: a game starting in an expired room in
   * between could lose it, a window small enough to accept (the game's next write would then
   * fail on the foreign key, and the players would get a 404 on reload).
   */
  async function sweepExpiredRooms(request: FastifyRequest): Promise<void> {
    try {
      const deleted = await deleteExpiredRooms(db, {
        before: new Date(now() - ROOM_TTL_MS),
        keep: roomsInUse(registry, engine),
        limit: ROOM_SWEEP_LIMIT,
      });
      deleted.forEach(forget);
      if (deleted.length > 0) request.log.info({ count: deleted.length }, 'expired rooms deleted');
    } catch (error) {
      request.log.warn({ err: error }, 'expired rooms sweep failed');
    }
  }

  /**
   * The player this request's cookie names in the room, added back to memory if needed, with
   * the cookie renewed. Null without a valid cookie or for a kicked player, whose cookie goes.
   */
  function currentPlayer(
    request: FastifyRequest,
    reply: FastifyReply,
    room: Room,
  ): RegisteredPlayer | null {
    const identity = cookies.read(request, room.code, room.streamerId, now());
    if (!identity) return null;
    const player = registry.restore(identity);
    if (!player) {
      cookies.clear(reply, room.code);
      return null;
    }
    cookies.set(reply, room.code, identity, now());
    return player;
  }

  async function roomResponse(room: Room, player: RegisteredPlayer | null): Promise<RoomResponse> {
    return {
      code: room.code,
      me: player && toRoomPlayer(player),
      settings: player?.isHost ? await getSettings(db, room.streamerId) : null,
    };
  }

  app.post('/api/rooms', { onRequest: rateLimits.create }, async (request, reply) => {
    const parsed = roomNameRequestSchema.safeParse(request.body);
    if (!parsed.success) return invalidName(reply, parsed.error);
    const hostName = parsed.data.name;

    let room: Room | null = null;
    for (let attempt = 0; !room && attempt < MAX_CODE_ATTEMPTS; attempt++) {
      room = await createRoom(
        db,
        { code: generateRoomCode(randomBytes), hostName },
        new Date(now()),
      );
    }
    if (!room) throw new Error('Could not draw a free room code');

    // A brand-new room is empty, so the host always gets in.
    const joined = registry.join(room.streamerId, { name: hostName, isHost: true });
    if (!joined.ok) throw new Error(`The host couldn't join a new room: ${joined.reason}`);
    const identity: RoomIdentity = {
      roomId: room.streamerId,
      playerId: joined.player.id,
      name: joined.player.name,
      isHost: true,
    };
    cookies.set(reply, room.code, identity, now());
    await sweepExpiredRooms(request);
    const body: CreateRoomResponse = { code: room.code };
    return reply.code(201).send(body);
  });

  app.get<{ Params: CodeParams }>('/api/rooms/:code', async (request, reply) => {
    const room = await findLiveRoom(request.params.code);
    if (!room) return notFound(reply);
    return roomResponse(room, currentPlayer(request, reply, room));
  });

  app.post<{ Params: CodeParams }>(
    '/api/rooms/:code/players',
    { onRequest: rateLimits.join },
    async (request, reply) => {
      const room = await findLiveRoom(request.params.code);
      if (!room) return notFound(reply);
      // Already in (a second tab, a double submit): nothing to join.
      const current = currentPlayer(request, reply, room);
      if (current) return roomResponse(room, current);

      const parsed = roomNameRequestSchema.safeParse(request.body);
      if (!parsed.success) return invalidName(reply, parsed.error);
      const joined = registry.join(room.streamerId, { name: parsed.data.name, isHost: false });
      if (!joined.ok) {
        return reply
          .code(409)
          .send({ error: joined.reason === 'full' ? ROOM_FULL_ERROR : NAME_TAKEN_ERROR });
      }
      await touchRoom(db, room.streamerId, new Date(now()));
      cookies.set(
        reply,
        room.code,
        {
          roomId: room.streamerId,
          playerId: joined.player.id,
          name: joined.player.name,
          isHost: false,
        },
        now(),
      );
      return reply.code(201).send(await roomResponse(room, joined.player));
    },
  );

  app.patch<{ Params: CodeParams }>('/api/rooms/:code/settings', async (request, reply) => {
    const room = await findLiveRoom(request.params.code);
    if (!room) return notFound(reply);
    const player = currentPlayer(request, reply, room);
    if (!player) return reply.code(401).send({ error: 'UNAUTHORIZED' });
    if (!player.isHost) return reply.code(403).send({ error: 'NOT_ROOM_HOST' });

    const parsed = roomSettingsPatchSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: 'INVALID_SETTINGS', message: z.prettifyError(parsed.error) });
    }
    const locked = settingsLockedByGame(engine, room.streamerId, parsed.data);
    if (locked.length > 0) return reply.code(409).send(settingsLockedError(locked));

    const settings = await updateSettings(db, room.streamerId, parsed.data);
    engine.updateSettings(room.streamerId, settings);
    return settings;
  });

  done();
};
