import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerOriginCheck } from './auth/origin';
import { registerSession } from './auth/session';
import type { Env } from './config/env';
import { createDb, type Database } from './db/client';
import { authRoutes } from './routes/auth';
import { healthRoutes } from './routes/health';
import { meRoutes } from './routes/me';

// Server-side prefixes: never answered with the SPA's index.html.
const API_PREFIXES = ['/api/', '/auth/', '/ws/', '/webhooks/'];

export type AppOptions = {
  /** Database client; built from DATABASE_URL when not given (tests pass their own). */
  db?: Database;
};

export async function buildApp(env: Env, options: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.LOG_LEVEL,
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

  await app.register(healthRoutes);
  registerOriginCheck(app, env.PUBLIC_BASE_URL);

  // Outside unit tests both are guaranteed by loadEnv; without them only /health is served.
  const db = options.db ?? (env.DATABASE_URL ? createDb(env.DATABASE_URL) : undefined);
  if (db && !options.db) app.addHook('onClose', () => db.$client.end({ timeout: 5 }));
  if (db && env.SESSION_SECRET) {
    await registerSession(app, {
      secret: env.SESSION_SECRET,
      secure: env.NODE_ENV === 'production',
    });
    await app.register(authRoutes, { db, devLogin: env.NODE_ENV !== 'production' });
    await app.register(meRoutes, { db, publicBaseUrl: env.PUBLIC_BASE_URL });
  }

  // In production the same process serves the web build (dashboard + overlay).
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
