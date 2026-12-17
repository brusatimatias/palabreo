import type { FastifyPluginCallback } from 'fastify';
import type { HealthResponse } from '@palabreo/shared';

// Render's health check. It must not touch the database, so it doesn't keep Neon awake.
export const healthRoutes: FastifyPluginCallback = (app, _options, done) => {
  app.get('/health', (): HealthResponse => {
    return { status: 'ok', uptimeSeconds: Math.round(process.uptime()) };
  });
  done();
};
