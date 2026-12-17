import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Env } from './config/env';
import { healthRoutes } from './routes/health';

// Server-side prefixes: never answered with the SPA's index.html.
const API_PREFIXES = ['/api/', '/auth/', '/ws/', '/webhooks/'];

export async function buildApp(env: Env): Promise<FastifyInstance> {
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
