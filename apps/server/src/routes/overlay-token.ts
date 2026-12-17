// POST /api/overlay-token/rotate (§5.6, §7.9 "Regenerar URL"): a new overlay URL. Overlays
// still open with the old token are closed at once (§8).
import type { OverlayTokenRotateResponse } from '@palabreo/shared';
import type { FastifyPluginCallback } from 'fastify';
import { currentStreamerId, requireSession } from '../auth/session';
import type { Database } from '../db/client';
import { rotateOverlayToken } from '../db/repositories/streamers';
import type { ChannelEvents } from '../realtime/channel-events';
import { overlayUrl } from './me';

export type OverlayTokenRoutesOptions = {
  db: Database;
  publicBaseUrl: string;
  channelEvents: ChannelEvents;
};

export const overlayTokenRoutes: FastifyPluginCallback<OverlayTokenRoutesOptions> = (
  app,
  { db, publicBaseUrl, channelEvents },
  done,
) => {
  app.post(
    '/api/overlay-token/rotate',
    { preHandler: requireSession },
    async (request): Promise<OverlayTokenRotateResponse> => {
      const streamerId = currentStreamerId(request);
      const token = await rotateOverlayToken(db, streamerId);
      channelEvents.notify(streamerId, { type: 'overlay.tokenRotated' });
      return { overlayUrl: overlayUrl(publicBaseUrl, token) };
    },
  );
  done();
};
