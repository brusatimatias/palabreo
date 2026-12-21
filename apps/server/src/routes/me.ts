// GET /api/me (§5.6): the logged-in streamer. The game page asks for it on every load (and when
// its socket keeps failing), so every call renews the session (§8).
import type { MeResponse } from '@palabreo/shared';
import type { FastifyPluginCallback } from 'fastify';
import { currentStreamerId, logOut, renewSession, requireSession } from '../auth/session';
import type { Database } from '../db/client';
import { findStreamerById, type Streamer } from '../db/repositories/streamers';

/** A streamer that logs in: every one but a room's row, which never has a session (§13). */
type LoggedInStreamer = Streamer & { platform: MeResponse['platform'] };

function isLoggedInStreamer(streamer: Streamer): streamer is LoggedInStreamer {
  return streamer.platform !== 'room';
}

export function toMeResponse(streamer: LoggedInStreamer): MeResponse {
  return {
    id: streamer.id,
    platform: streamer.platform,
    login: streamer.login,
    displayName: streamer.displayName,
    avatarUrl: streamer.avatarUrl,
  };
}

export type MeRoutesOptions = { db: Database };

export const meRoutes: FastifyPluginCallback<MeRoutesOptions> = (app, { db }, done) => {
  app.get('/api/me', { preHandler: requireSession }, async (request, reply) => {
    const streamer = await findStreamerById(db, currentStreamerId(request));
    if (!streamer || !isLoggedInStreamer(streamer)) {
      // The account was deleted (or the id is a room's, which no login sets): the cookie is no
      // longer valid.
      logOut(request);
      return reply.code(401).send({ error: 'UNAUTHORIZED' });
    }
    // Every call starts the 30 days again (§8): the cookie is issued anew.
    renewSession(request);
    return toMeResponse(streamer);
  });
  done();
};
