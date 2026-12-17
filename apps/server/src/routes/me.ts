// GET /api/me (§5.6): the logged-in streamer, with the overlay URL to paste in OBS.
import type { MeResponse } from '@palabreo/shared';
import type { FastifyPluginCallback } from 'fastify';
import { currentStreamerId, logOut, requireSession } from '../auth/session';
import type { Database } from '../db/client';
import { findStreamerById, type Streamer } from '../db/repositories/streamers';

export function overlayUrl(publicBaseUrl: string, overlayToken: string): string {
  return new URL(`/overlay/${encodeURIComponent(overlayToken)}`, publicBaseUrl).toString();
}

export function toMeResponse(streamer: Streamer, publicBaseUrl: string): MeResponse {
  return {
    id: streamer.id,
    platform: streamer.platform,
    login: streamer.login,
    displayName: streamer.displayName,
    avatarUrl: streamer.avatarUrl,
    overlayUrl: overlayUrl(publicBaseUrl, streamer.overlayToken),
  };
}

export type MeRoutesOptions = { db: Database; publicBaseUrl: string };

export const meRoutes: FastifyPluginCallback<MeRoutesOptions> = (
  app,
  { db, publicBaseUrl },
  done,
) => {
  app.get('/api/me', { preHandler: requireSession }, async (request, reply) => {
    const streamer = await findStreamerById(db, currentStreamerId(request));
    if (!streamer) {
      // The account was deleted: the cookie is no longer valid.
      logOut(request);
      return reply.code(401).send({ error: 'UNAUTHORIZED' });
    }
    return toMeResponse(streamer, publicBaseUrl);
  });
  done();
};
