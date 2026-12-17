// Login and logout (§5.6). OAuth for Twitch and Kick comes in steps 10 and 11; until then the
// development login gives a fake `dev` streamer so the dashboard and the game work locally.
import type { FastifyPluginCallback } from 'fastify';
import type { Database } from '../db/client';
import { upsertDevStreamer } from '../db/repositories/streamers';
import { logIn, logOut } from '../auth/session';
import { AUTH_RATE_LIMIT } from '../http/rate-limit';

export type AuthRoutesOptions = { db: Database; devLogin: boolean };

export const authRoutes: FastifyPluginCallback<AuthRoutesOptions> = (
  app,
  { db, devLogin },
  done,
) => {
  // Only registered with NODE_ENV=development (and in tests): never in production.
  if (devLogin) {
    app.post('/auth/dev/login', { config: { rateLimit: AUTH_RATE_LIMIT } }, async (request) => {
      const streamer = await upsertDevStreamer(db);
      logIn(request, streamer.id);
      return { ok: true };
    });
  }

  app.post('/auth/logout', { config: { rateLimit: AUTH_RATE_LIMIT } }, (request, reply) => {
    logOut(request);
    return reply.code(204).send();
  });
  done();
};
