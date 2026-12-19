// WebSocket endpoint (§5.3): /ws/dashboard, the game page of the channel owner, authorized by
// session cookie and same-origin check (§8). It gets a `state.snapshot` on connect, then
// incremental events; it sends the dashboard commands (§5.5) and `ping`, answered with `pong`
// carrying the server clock.
import { dashboardClientMessageSchema } from '@palabreo/shared';
import type { WebSocket } from '@fastify/websocket';
import type { FastifyPluginCallback, FastifyReply, FastifyRequest } from 'fastify';
import { hasAllowedOrigin } from '../auth/origin';
import { sessionStreamerId } from '../auth/session';
import type { Database } from '../db/client';
import { findStreamerById } from '../db/repositories/streamers';
import type { GameEngine } from '../engine';
import type { ChannelEvents } from '../realtime/channel-events';
import type { ChannelLifecycle } from '../realtime/channel-lifecycle';
import type { RealtimeHub } from '../realtime/hub';
import type { RateLimitHook } from '../http/rate-limit';
import { onMessages, runGameCommand } from './ws-messages';

export type WsRoutesOptions = {
  db: Database;
  engine: Pick<GameEngine, 'handleCommand'>;
  hub: RealtimeHub;
  channelEvents: ChannelEvents;
  lifecycle: Pick<ChannelLifecycle, 'pageOpened'>;
  publicBaseUrl: string;
  /** Upgrade attempts per IP. */
  rateLimit: RateLimitHook;
};

export const wsRoutes: FastifyPluginCallback<WsRoutesOptions> = (app, options, done) => {
  const { db, engine, hub, channelEvents, lifecycle, rateLimit } = options;
  const allowedOrigin = new URL(options.publicBaseUrl).origin;
  // The channel each authorized upgrade request belongs to; set before the upgrade.
  const channels = new WeakMap<FastifyRequest, string>();

  function start(socket: WebSocket, request: FastifyRequest): string {
    const channelId = channels.get(request);
    if (!channelId) throw new Error('WebSocket request without an authorized channel');
    hub.connect(channelId, socket).catch((error: unknown) => {
      request.log.error({ err: error, channelId }, 'websocket snapshot failed');
      socket.close(1011, 'snapshot failed');
    });
    return channelId;
  }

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
        channels.set(request, streamer.id);
        // An open game page is when the channel's chat is listened to (no-op if it already
        // is, §12). Its status reaches the page as `connection.status`.
        void lifecycle.pageOpened({
          channelId: streamer.id,
          platform: streamer.platform,
          platformUserId: streamer.platformUserId,
          login: streamer.login,
        });
      },
    },
    (socket, request) => {
      const channelId = start(socket, request);
      onMessages(socket, dashboardClientMessageSchema, (message) => {
        if (message.type === 'ping') {
          hub.reply(socket, { type: 'pong', serverNow: Date.now() });
          return;
        }
        runGameCommand(
          { engine, channelEvents, hub, log: request.log },
          channelId,
          socket,
          message,
        );
      });
    },
  );

  done();
};
