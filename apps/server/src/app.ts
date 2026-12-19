import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ChatService } from './adapters/chat-service';
import { DevChatAdapter } from './adapters/dev/dev-adapter';
import { createKickApi } from './adapters/kick/api';
import { KickChatAdapter } from './adapters/kick/kick-adapter';
import { KickTokens } from './adapters/kick/tokens';
import { createKickSignatureVerifier } from './adapters/kick/webhook';
import { RoomAdapter } from './adapters/room/room-adapter';
import { createHelix } from './adapters/twitch/helix';
import { TwitchTokens } from './adapters/twitch/tokens';
import { TwitchChatAdapter } from './adapters/twitch/twitch-adapter';
import type { ChatAdapter } from './adapters/types';
import { registerOriginCheck } from './auth/origin';
import { createRoomCookies } from './auth/room-cookie';
import { registerSession } from './auth/session';
import { createTokenCipher } from './auth/token-cipher';
import { createKickOAuth } from './auth/kick-oauth';
import { createKickAppTokenProvider } from './adapters/kick/app-token';
import { createTwitchOAuth } from './auth/twitch-oauth';
import type { Env } from './config/env';
import { createDb, type Database } from './db/client';
import { registerRateLimit } from './http/rate-limit';
import { registerSecurityHeaders } from './http/security-headers';
import { createEngineStore } from './db/engine-store';
import { findResumableGame } from './db/repositories/game-sessions';
import { ChannelLifecycle } from './realtime/channel-lifecycle';
import { findStreamerTokens, updateStreamerTokens } from './db/repositories/streamers';
import { getSettings } from './db/repositories/settings';
import { GameEngine, isGameRunning } from './engine';
import { ChannelEvents } from './realtime/channel-events';
import { RealtimeHub } from './realtime/hub';
import { RoomRegistry } from './rooms/registry';
import { authRoutes } from './routes/auth';
import { kickAuthRoutes } from './routes/auth-kick';
import { twitchAuthRoutes } from './routes/auth-twitch';
import { devChatRoutes } from './routes/dev-chat';
import { healthRoutes } from './routes/health';
import { meRoutes } from './routes/me';
import { regionsRoutes } from './routes/regions';
import { roomRoutes } from './routes/rooms';
import { roomWsRoutes } from './routes/ws-room';
import { settingsRoutes } from './routes/settings';
import { kickWebhookRoutes } from './routes/webhooks-kick';
import { wsRoutes } from './routes/ws';

/**
 * Request log line without the query string: OAuth callbacks carry the authorization `code` and
 * `state` there, which must never reach the logs (§8).
 */
export function serializeRequest(request: FastifyRequest) {
  return {
    method: request.method,
    url: request.url.split('?')[0],
    remoteAddress: request.ip,
  };
}

/**
 * The development login and chat simulator. They fail closed: only with NODE_ENV development
 * or test *and* a localhost PUBLIC_BASE_URL, so a production box that misses NODE_ENV (it
 * defaults to development) still never exposes them.
 */
export function devToolsEnabled(env: Env): boolean {
  const { hostname } = new URL(env.PUBLIC_BASE_URL);
  return (
    (env.NODE_ENV === 'development' || env.NODE_ENV === 'test') &&
    (hostname === 'localhost' || hostname === '127.0.0.1')
  );
}

/** Largest WebSocket frame accepted: clients only send small JSON commands and pings. */
export const WS_MAX_PAYLOAD_BYTES = 4096;

// Server-side prefixes: never answered with the SPA's index.html.
const API_PREFIXES = ['/api/', '/auth/', '/ws/', '/webhooks/'];

export type AppOptions = {
  /** Database client; built from DATABASE_URL when not given (tests pass their own). */
  db?: Database;
  /** HTTP client for Twitch's and Kick's APIs; tests answer for them with a fake. */
  fetch?: typeof fetch;
  /**
   * Deletes the Kick chat subscriptions a previous run left behind, once the app is ready (§12).
   * Only the real server (`index.ts`) turns it on: tests don't expect those Kick requests.
   */
  sweepKickSubscriptions?: boolean;
};

export async function buildApp(env: Env, options: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    // The client IP for rate limiting comes through this many trusted proxies (none locally):
    // the hops nearest to the server are trusted, so a client can't pick its own IP.
    trustProxy:
      env.TRUST_PROXY_HOPS > 0
        ? (_address: string, hop: number) => hop < env.TRUST_PROXY_HOPS
        : false,
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.LOG_LEVEL,
            serializers: { req: serializeRequest },
            // Never log secrets: cookies, auth headers or OAuth tokens.
            redact: [
              'req.headers.authorization',
              'req.headers.cookie',
              '*.access_token',
              '*.refresh_token',
            ],
            ...(env.NODE_ENV === 'development' && { transport: { target: 'pino-pretty' } }),
          },
  });

  // First, so every response carries them (API, upgrades and the web build).
  await registerSecurityHeaders(app, {
    publicBaseUrl: env.PUBLIC_BASE_URL,
    production: env.NODE_ENV === 'production',
  });

  const rateLimits = await registerRateLimit(app);

  await app.register(healthRoutes);
  await app.register(regionsRoutes);
  registerOriginCheck(app, env.PUBLIC_BASE_URL);

  // Outside unit tests both are guaranteed by loadEnv; without them only /health is served.
  const db = options.db ?? (env.DATABASE_URL ? createDb(env.DATABASE_URL) : undefined);
  if (db && !options.db) app.addHook('onClose', () => db.$client.end({ timeout: 5 }));
  if (db && env.SESSION_SECRET) {
    await registerSession(app, {
      secret: env.SESSION_SECRET,
      secure: env.NODE_ENV === 'production',
    });
    const devTools = devToolsEnabled(env);
    await app.register(authRoutes, { db, devLogin: devTools, rateLimit: rateLimits.auth });

    // Platform logins need somewhere to keep their tokens encrypted (§8).
    const cipher = env.TOKEN_ENCRYPTION_KEY ? createTokenCipher(env.TOKEN_ENCRYPTION_KEY) : null;
    const twitchOAuth =
      cipher && env.TWITCH_CLIENT_ID && env.TWITCH_CLIENT_SECRET
        ? createTwitchOAuth(
            {
              clientId: env.TWITCH_CLIENT_ID,
              clientSecret: env.TWITCH_CLIENT_SECRET,
              redirectUri: new URL('/auth/twitch/callback', env.PUBLIC_BASE_URL).toString(),
            },
            { fetch: options.fetch },
          )
        : null;
    await app.register(twitchAuthRoutes, {
      db,
      rateLimit: rateLimits.auth,
      twitch: twitchOAuth && cipher ? { oauth: twitchOAuth, cipher } : null,
    });
    const kickOAuth =
      cipher && env.KICK_CLIENT_ID && env.KICK_CLIENT_SECRET
        ? createKickOAuth(
            {
              clientId: env.KICK_CLIENT_ID,
              clientSecret: env.KICK_CLIENT_SECRET,
              redirectUri: new URL('/auth/kick/callback', env.PUBLIC_BASE_URL).toString(),
            },
            { fetch: options.fetch },
          )
        : null;
    await app.register(kickAuthRoutes, {
      db,
      rateLimit: rateLimits.auth,
      kick: kickOAuth && cipher ? { oauth: kickOAuth, cipher } : null,
    });
    await app.register(meRoutes, { db });

    const channelEvents = new ChannelEvents();
    const engine = new GameEngine({
      store: createEngineStore(db),
      emit: (channelId, events) => channelEvents.publishEvents(channelId, events),
      onError: (channelId, error) => app.log.error({ err: error, channelId }, 'game engine error'),
    });
    // Online rooms (§13): players in memory, each one's identity in their room cookie.
    const roomRegistry = new RoomRegistry(randomUUID);
    const roomCookies = createRoomCookies({
      secret: env.SESSION_SECRET,
      secure: env.NODE_ENV === 'production',
    });
    const hub = new RealtimeHub({
      channelEvents,
      getState: (channelId) => engine.getState(channelId),
      roomPlayers: (roomId) =>
        roomRegistry.players(roomId).map(({ id, name, isHost, online }) => ({
          id,
          name,
          isHost,
          online,
        })),
      // Read on connect and on settings changes or game resets: never per chat message (§12).
      loadContext: async (channelId, state) => {
        const settings = await getSettings(db, channelId);
        const saved = state && isGameRunning(state) ? null : await findResumableGame(db, channelId);
        return {
          soundEnabled: settings.soundEnabled,
          resumable: saved ? { level: saved.snapshot.level } : null,
        };
      },
      now: Date.now,
      onError: (channelId, error) => app.log.error({ err: error, channelId }, 'realtime error'),
    });
    hub.startHeartbeat();

    const devChat = new DevChatAdapter();
    // Rooms have no platform behind them, so their adapter runs everywhere, production included.
    const roomChat = new RoomAdapter();
    const adapters: ChatAdapter[] = devTools ? [devChat, roomChat] : [roomChat];
    if (twitchOAuth && cipher && env.TWITCH_CLIENT_ID) {
      const logChatError = (channelId: string, error: unknown) =>
        app.log.warn({ err: error, channelId }, 'twitch chat');
      const tokens = new TwitchTokens({
        store: {
          find: (channelId) => findStreamerTokens(db, channelId),
          save: (channelId, stored) => updateStreamerTokens(db, channelId, stored),
        },
        cipher,
        oauth: twitchOAuth,
        onError: logChatError,
      });
      const twitchChat = new TwitchChatAdapter({
        tokens,
        helix: createHelix(env.TWITCH_CLIENT_ID, options.fetch),
        onError: logChatError,
      });
      app.addHook('onClose', (_instance, done) => {
        twitchChat.disconnectAll();
        tokens.stopAll();
        done();
      });
      adapters.push(twitchChat);
    }
    let kickChat: KickChatAdapter | null = null;
    if (kickOAuth && cipher) {
      const kickAdapter = new KickChatAdapter({
        tokens: new KickTokens({
          store: {
            find: (channelId) => findStreamerTokens(db, channelId),
            save: (channelId, stored) => updateStreamerTokens(db, channelId, stored),
          },
          cipher,
          oauth: kickOAuth,
        }),
        api: createKickApi(options.fetch),
        appToken: createKickAppTokenProvider(kickOAuth),
        onError: (channelId, error) => app.log.warn({ err: error, channelId }, 'kick chat'),
      });
      if (options.sweepKickSubscriptions) {
        app.addHook('onReady', (done) => {
          // In the background: Kick may be slow, and connects wait for the sweep anyway.
          kickAdapter
            .sweepOrphans()
            .then((count) => app.log.info({ count }, 'kick orphan subscriptions deleted'))
            .catch((error: unknown) =>
              app.log.warn({ err: error }, 'kick orphan subscriptions sweep failed'),
            );
          done();
        });
      }
      app.addHook('onClose', (_instance, done) => {
        kickAdapter.disconnectAll();
        done();
      });
      adapters.push(kickAdapter);
      kickChat = kickAdapter;
    }
    // Built right after the chat service, which reports statuses to it.
    let lifecycle: ChannelLifecycle | null = null;
    const chat = new ChatService({
      // The dev chat never runs in production.
      adapters,
      onMessage: (message) => engine.handleChatMessage(message),
      onStatus: (channelId, status) => {
        hub.setConnectionStatus(channelId, status);
        lifecycle?.statusChanged(channelId, status);
      },
      onError: (channelId, error) => app.log.error({ err: error, channelId }, 'chat error'),
    });
    const channelLifecycle = new ChannelLifecycle({
      chat,
      engine,
      hub,
      channelEvents,
      onError: (channelId, error) => app.log.warn({ err: error, channelId }, 'chat unsubscribe'),
      // An idle room's players leave memory; the room stays in the database until it expires.
      onTeardown: (channel) => {
        if (channel.platform === 'room') roomRegistry.release(channel.channelId);
      },
    });
    lifecycle = channelLifecycle;
    // Graceful shutdown (§12), before the database closes: no more teardowns, the pages (game
    // pages and room pages alike, both in the hub) hear `restarting` and are closed, then the
    // game timers stop and the writes in flight finish. Rooms continue like a streamer's game:
    // each player's cookie brings them back with the same id, so the saved ranking is still
    // theirs, and the host gets "Continuar desde el nivel X" (§13.4). index.ts bounds the whole
    // close to 10 s. This hook must stay registered before @fastify/websocket, whose own
    // preClose closes the sockets without the `restarting` notice.
    app.addHook('preClose', async () => {
      channelLifecycle.stop();
      hub.announceRestart();
      hub.closeAll();
      await engine.shutdown();
    });
    if (devTools) await app.register(devChatRoutes, { devChat });
    if (kickChat) {
      const kick = kickChat;
      await app.register(kickWebhookRoutes, {
        verifier: createKickSignatureVerifier({ fetch: options.fetch }),
        onChatMessage: (event, receivedAt) => kick.handleChatEvent(event, receivedAt),
      });
    }

    await app.register(fastifyWebsocket, { options: { maxPayload: WS_MAX_PAYLOAD_BYTES } });
    await app.register(wsRoutes, {
      db,
      engine,
      hub,
      channelEvents,
      lifecycle: channelLifecycle,
      publicBaseUrl: env.PUBLIC_BASE_URL,
      rateLimit: rateLimits.upgrade,
    });
    await app.register(roomWsRoutes, {
      db,
      registry: roomRegistry,
      cookies: roomCookies,
      engine,
      hub,
      channelEvents,
      lifecycle: channelLifecycle,
      roomChat,
      publicBaseUrl: env.PUBLIC_BASE_URL,
      rateLimit: rateLimits.upgrade,
      now: Date.now,
    });

    await app.register(settingsRoutes, { db, engine, channelEvents });

    await app.register(roomRoutes, {
      db,
      registry: roomRegistry,
      cookies: roomCookies,
      engine,
      rateLimits: { create: rateLimits.roomCreate, join: rateLimits.roomJoin },
      randomBytes,
      now: Date.now,
    });
  }

  // In production the same process serves the web build (the game page).
  // In development Vite serves it and proxies the API to this server.
  const webDist = fileURLToPath(new URL('../../web/dist', import.meta.url));
  if (env.NODE_ENV === 'production' && existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist, wildcard: false });
    app.setNotFoundHandler((request, reply) => {
      const isApi = API_PREFIXES.some((prefix) => request.url.startsWith(prefix));
      if (request.method !== 'GET' || isApi) {
        return reply.code(404).send({ error: 'NOT_FOUND' });
      }
      return reply.sendFile('index.html');
    });
  }

  return app;
}
