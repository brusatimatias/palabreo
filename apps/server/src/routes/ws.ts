// WebSocket endpoints (§5.3):
// - /ws/overlay?token=… — read-only, authorized by the overlay token (no login).
// - /ws/dashboard — the channel owner, by session cookie and same-origin check (§8); it sends
//   the dashboard commands (§5.5).
// Both get a `state.snapshot` on connect, then incremental events, and answer `ping` with
// `pong` carrying the server clock.
import {
  type Command,
  dashboardClientMessageSchema,
  OVERLAY_CLOSE_CODES,
  overlayClientMessageSchema,
} from '@palabreo/shared';
import type { WebSocket } from '@fastify/websocket';
import type { FastifyPluginCallback, FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { hasAllowedOrigin } from '../auth/origin';
import { sessionStreamerId } from '../auth/session';
import type { Database } from '../db/client';
import type { ChatService } from '../adapters/chat-service';
import {
  OVERLAY_TOKEN_PATTERN,
  findStreamerById,
  findStreamerByOverlayToken,
} from '../db/repositories/streamers';
import { CommandRejectedError, type GameEngine } from '../engine';
import type { ChannelEvents } from '../realtime/channel-events';
import type { ClientKind, RealtimeHub } from '../realtime/hub';
import type { RateLimitHook } from '../http/rate-limit';

export type WsRoutesOptions = {
  db: Database;
  engine: Pick<GameEngine, 'handleCommand'>;
  hub: RealtimeHub;
  channelEvents: ChannelEvents;
  chat: Pick<ChatService, 'connect'>;
  publicBaseUrl: string;
  /** Upgrade attempts per IP, both endpoints together. */
  rateLimit: RateLimitHook;
};

/** Commands after which the game was replaced or cleared: clients need a fresh snapshot. */
const RESETTING_COMMANDS = new Set<Command['type']>(['game.start', 'game.restart', 'game.stop']);

export const wsRoutes: FastifyPluginCallback<WsRoutesOptions> = (app, options, done) => {
  const { db, engine, hub, channelEvents, chat, rateLimit } = options;
  const allowedOrigin = new URL(options.publicBaseUrl).origin;
  // The channel each authorized upgrade request belongs to, and when it was checked; set
  // before the upgrade.
  const channels = new WeakMap<FastifyRequest, { channelId: string; authorizedAt: number }>();
  // Overlay upgrades whose token matched no channel: accepted only to be closed with a code the
  // browser can read (a refused upgrade looks like a server that is down, §7.6).
  const rejectedOverlays = new WeakSet<FastifyRequest>();

  const channelOf = (request: FastifyRequest) => {
    const channel = channels.get(request);
    if (!channel) throw new Error('WebSocket request without an authorized channel');
    return channel;
  };

  /** Reads JSON messages, validates them and drops anything else silently. */
  function onMessages<S extends z.ZodType>(
    socket: WebSocket,
    schema: S,
    handle: (message: z.infer<S>) => void,
  ): void {
    socket.on('message', (data, isBinary) => {
      // Text frames arrive as a Buffer (ws' default binaryType); anything else is not ours.
      if (isBinary || !Buffer.isBuffer(data)) return;
      let json: unknown;
      try {
        json = JSON.parse(data.toString('utf8'));
      } catch {
        return;
      }
      const parsed = schema.safeParse(json);
      if (parsed.success) handle(parsed.data);
    });
  }

  function start(socket: WebSocket, request: FastifyRequest, kind: ClientKind): string {
    const { channelId, authorizedAt } = channelOf(request);
    hub.connect(channelId, kind, socket, authorizedAt).catch((error: unknown) => {
      request.log.error({ err: error, channelId }, 'websocket snapshot failed');
      socket.close(1011, 'snapshot failed');
    });
    return channelId;
  }

  app.get(
    '/ws/overlay',
    {
      websocket: true,
      onRequest: rateLimit,
      preValidation: async (request: FastifyRequest) => {
        const { token } = request.query as { token?: unknown };
        const authorizedAt = Date.now();
        // Malformed tokens are rejected without a database query.
        const streamer =
          typeof token === 'string' && OVERLAY_TOKEN_PATTERN.test(token)
            ? await findStreamerByOverlayToken(db, token)
            : null;
        if (streamer) channels.set(request, { channelId: streamer.id, authorizedAt });
        else rejectedOverlays.add(request);
      },
    },
    (socket, request) => {
      if (rejectedOverlays.has(request)) {
        // The overlay stops reconnecting and tells the streamer to copy the new URL.
        socket.close(OVERLAY_CLOSE_CODES.invalidToken, 'invalid overlay token');
        return;
      }
      start(socket, request, 'overlay');
      onMessages(socket, overlayClientMessageSchema, () => {
        hub.reply(socket, { type: 'pong', serverNow: Date.now() });
      });
    },
  );

  app.get(
    '/ws/dashboard',
    {
      websocket: true,
      onRequest: rateLimit,
      preValidation: async (request: FastifyRequest, reply: FastifyReply) => {
        // A browser always sends Origin on WebSocket upgrades: this blocks cross-site sockets
        // riding on the session cookie (§8).
        if (!hasAllowedOrigin(request, allowedOrigin)) {
          return reply.code(403).send({ error: 'FORBIDDEN_ORIGIN' });
        }
        const streamerId = sessionStreamerId(request);
        const streamer = streamerId ? await findStreamerById(db, streamerId) : null;
        if (!streamer) return reply.code(401).send({ error: 'UNAUTHORIZED' });
        channels.set(request, { channelId: streamer.id, authorizedAt: Date.now() });
        // An open dashboard is when the channel's chat is listened to (no-op if it already is).
        // Its status reaches the dashboard as `connection.status`.
        void chat.connect({
          channelId: streamer.id,
          platform: streamer.platform,
          platformUserId: streamer.platformUserId,
          login: streamer.login,
        });
      },
    },
    (socket, request) => {
      const channelId = start(socket, request, 'dashboard');
      onMessages(socket, dashboardClientMessageSchema, (message) => {
        if (message.type === 'ping') {
          hub.reply(socket, { type: 'pong', serverNow: Date.now() });
          return;
        }
        engine
          .handleCommand(channelId, message)
          .then(() => {
            if (RESETTING_COMMANDS.has(message.type)) {
              channelEvents.notify(channelId, { type: 'game.reset' });
            }
          })
          .catch((error: unknown) => {
            // Only a closed set of reasons reaches the client; details stay in the logs.
            const rejected = error instanceof CommandRejectedError;
            const log = { err: error, channelId, command: message.type };
            if (rejected) request.log.info(log, 'command rejected');
            else request.log.error(log, 'command failed');
            hub.reply(socket, {
              type: 'command.rejected',
              command: message.type,
              reason: rejected ? error.reason : 'internal',
            });
          });
      });
    },
  );

  done();
};
