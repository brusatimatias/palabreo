// GET/PATCH /api/settings (§5.6, §7.9). The body is validated with the shared Zod schema;
// region and round length can't change while a game is running, since the game keeps the
// values it started with.
import {
  ROUND_LOCKED_SETTINGS,
  SETTINGS_LOCKED_ERROR,
  type Settings,
  settingsPatchSchema,
} from '@palabreo/shared';
import type { FastifyPluginCallback } from 'fastify';
import { z } from 'zod';
import { currentStreamerId, requireSession } from '../auth/session';
import type { Database } from '../db/client';
import { getSettings, updateSettings } from '../db/repositories/settings';
import { type GameEngine, isGameRunning } from '../engine';
import type { ChannelEvents } from '../realtime/channel-events';

export type SettingsRoutesOptions = {
  db: Database;
  engine: Pick<GameEngine, 'getState' | 'updateSettings'>;
  channelEvents: ChannelEvents;
};

/** Fields whose change the overlay shows right away (§5.3: a fresh snapshot is pushed). */
const OVERLAY_FIELDS = ['overlayLayout', 'soundEnabled'] as const satisfies (keyof Settings)[];

export const settingsRoutes: FastifyPluginCallback<SettingsRoutesOptions> = (
  app,
  { db, engine, channelEvents },
  done,
) => {
  app.get('/api/settings', { preHandler: requireSession }, (request) =>
    getSettings(db, currentStreamerId(request)),
  );

  app.patch('/api/settings', { preHandler: requireSession }, async (request, reply) => {
    const parsed = settingsPatchSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: 'INVALID_SETTINGS', message: z.prettifyError(parsed.error) });
    }
    const streamerId = currentStreamerId(request);
    const patch = parsed.data;

    const state = engine.getState(streamerId);
    const locked = ROUND_LOCKED_SETTINGS.filter((field) => patch[field] !== undefined);
    if (state && isGameRunning(state) && locked.length > 0) {
      return reply.code(409).send({
        error: SETTINGS_LOCKED_ERROR,
        message: `${locked.join(', ')} can't change while a game is running`,
      });
    }

    const settings = await updateSettings(db, streamerId, patch);
    engine.updateSettings(streamerId, settings);
    if (OVERLAY_FIELDS.some((field) => patch[field] !== undefined)) {
      channelEvents.notify(streamerId, { type: 'settings.changed' });
    }
    return settings;
  });

  done();
};
