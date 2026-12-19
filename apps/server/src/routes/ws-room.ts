// The room socket (§5.3, §13.3–§13.5): /ws/room/:code, one per player, authorized by the
// player's room cookie and the same-origin check (§8). It gets the room's `state.snapshot` with
// the player list on connect, then the game events and `room.players`. Any player sends
// `guess` and `ping`; only the host's game commands and kicks are applied (§5.5).
import { ROOM_NOT_FOUND_ERROR, roomClientMessageSchema } from '@palabreo/shared';
import type { WebSocket } from '@fastify/websocket';
import type { FastifyPluginCallback, FastifyReply, FastifyRequest } from 'fastify';
import type { RoomAdapter } from '../adapters/room/room-adapter';
import type { RoomCookies } from '../auth/room-cookie';
import { hasAllowedOrigin } from '../auth/origin';
import type { Database } from '../db/client';
import type { GameEngine } from '../engine';
import type { RateLimitHook } from '../http/rate-limit';
import type { ChannelEvents } from '../realtime/channel-events';
import type { ChannelLifecycle } from '../realtime/channel-lifecycle';
import type { RealtimeHub } from '../realtime/hub';
import { createRoomLookup } from '../rooms/lookup';
import type { RoomRegistry } from '../rooms/registry';
import { onMessages, runGameCommand } from './ws-messages';

export type RoomWsRoutesOptions = {
  db: Database;
  registry: RoomRegistry;
  cookies: Pick<RoomCookies, 'read'>;
  engine: Pick<GameEngine, 'getState' | 'release' | 'handleCommand'>;
  hub: RealtimeHub;
  channelEvents: ChannelEvents;
  lifecycle: Pick<ChannelLifecycle, 'pageOpened'>;
  roomChat: Pick<RoomAdapter, 'guess'>;
  publicBaseUrl: string;
  /** Upgrade attempts per IP: the same group as the game page's socket. */
  rateLimit: RateLimitHook;
  now: () => number;
};

/** Close code for a socket the same player replaced with a newer one (another tab). */
export const REPLACED_CLOSE = 4000;

/** Close code right after `room.closed`: the host kicked the player out. */
export const KICKED_CLOSE = 4001;

type Seat = { roomId: string; playerId: string };

export const roomWsRoutes: FastifyPluginCallback<RoomWsRoutesOptions> = (app, options, done) => {
  const { db, registry, cookies, engine, hub, channelEvents, lifecycle, roomChat, now } = options;
  const allowedOrigin = new URL(options.publicBaseUrl).origin;
  const lookup = createRoomLookup({ db, registry, engine, now });
  // The room and player each authorized upgrade request belongs to; set before the upgrade.
  const seats = new WeakMap<FastifyRequest, Seat>();
  // Each player's one socket, by room and player id.
  const sockets = new Map<string, Map<string, WebSocket>>();

  function socketOf(roomId: string, playerId: string): WebSocket | undefined {
    return sockets.get(roomId)?.get(playerId);
  }

  /** Takes a player's socket out of the map; false when it isn't theirs anymore. */
  function unseat(roomId: string, playerId: string, socket: WebSocket): boolean {
    const room = sockets.get(roomId);
    if (room?.get(playerId) !== socket) return false;
    room.delete(playerId);
    if (room.size === 0) sockets.delete(roomId);
    return true;
  }

  /** The host kicks a guest out (§13.3): told why, disconnected, and the rest see the list. */
  function kick(roomId: string, playerId: string): void {
    if (!registry.kick(roomId, playerId)) return;
    const socket = socketOf(roomId, playerId);
    if (socket && unseat(roomId, playerId, socket)) {
      hub.reply(socket, { type: 'room.closed', reason: 'kicked' });
      socket.close(KICKED_CLOSE, 'kicked');
    }
    hub.broadcastRoomPlayers(roomId);
  }

  app.get<{ Params: { code: string } }>(
    '/ws/room/:code',
    {
      websocket: true,
      onRequest: options.rateLimit,
      preValidation: async (request, reply: FastifyReply) => {
        // A browser always sends Origin on WebSocket upgrades: this blocks cross-site sockets
        // riding on the room cookie (§8).
        if (!hasAllowedOrigin(request, allowedOrigin)) {
          return reply.code(403).send({ error: 'FORBIDDEN_ORIGIN' });
        }
        const room = await lookup.findLive(request.params.code);
        if (!room) return reply.code(404).send({ error: ROOM_NOT_FOUND_ERROR });
        // The cookie alone is enough, also after a restart emptied the registry (§13.4); a
        // kicked player's cookie is refused.
        const identity = cookies.read(request, room.code, room.streamerId, now());
        const player = identity && registry.restore(identity);
        if (!player) return reply.code(401).send({ error: 'UNAUTHORIZED' });
        seats.set(request, { roomId: room.streamerId, playerId: player.id });
        // An open room page keeps the room active for the channel lifecycle, like a game page
        // (§12): after 5 min with no page and no game, its players leave memory.
        void lifecycle.pageOpened({
          channelId: room.streamerId,
          platform: 'room',
          platformUserId: room.code,
          login: room.code,
        });
      },
    },
    (socket, request) => {
      const seat = seats.get(request);
      if (!seat) throw new Error('Room WebSocket request without an authorized player');
      const { roomId, playerId } = seat;
      // Kicked between the upgrade check and now.
      if (!registry.get(roomId, playerId)) {
        socket.close(KICKED_CLOSE, 'kicked');
        return;
      }

      // One socket per player: the newest wins, and the old one's close changes nothing.
      const previous = socketOf(roomId, playerId);
      const room = sockets.get(roomId) ?? new Map<string, WebSocket>();
      room.set(playerId, socket);
      sockets.set(roomId, room);
      previous?.close(REPLACED_CLOSE, 'replaced by a newer connection');

      registry.setOnline(roomId, playerId, true);
      // The others hear it now. This socket gets the list in its snapshot, composed when it
      // joins the hub (after this update), so it already shows the player online.
      hub.broadcastRoomPlayers(roomId);
      hub.connect(roomId, socket, 'room').catch((error: unknown) => {
        request.log.error({ err: error, roomId }, 'room websocket snapshot failed');
        socket.close(1011, 'snapshot failed');
      });
      socket.on('close', () => {
        if (!unseat(roomId, playerId, socket)) return;
        registry.setOnline(roomId, playerId, false);
        hub.broadcastRoomPlayers(roomId);
      });

      const commands = { engine, channelEvents, hub, log: request.log };
      onMessages(socket, roomClientMessageSchema, (message) => {
        // Read on every message: the host may have kicked this player meanwhile.
        const player = registry.get(roomId, playerId);
        if (!player || socketOf(roomId, playerId) !== socket) return;
        switch (message.type) {
          case 'ping':
            hub.reply(socket, { type: 'pong', serverNow: now() });
            return;
          case 'guess':
            roomChat.guess(roomId, player, message.text);
            return;
          case 'room.kick':
            if (player.isHost) kick(roomId, message.playerId);
            return;
          default:
            // A guest's page has no game controls: anything else from one is dropped.
            if (player.isHost) runGameCommand(commands, roomId, socket, message);
        }
      });
    },
  );

  done();
};
