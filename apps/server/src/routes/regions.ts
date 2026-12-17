// GET /api/regions (§5.6): the dictionary region selector's options, in display order (§7.9).
import { REGION_PROFILES, type RegionsResponse } from '@palabreo/shared';
import type { FastifyPluginCallback } from 'fastify';

const REGIONS: RegionsResponse = REGION_PROFILES.map(({ id, label, help }) => ({
  id,
  label,
  help,
}));

export const regionsRoutes: FastifyPluginCallback = (app, _options, done) => {
  app.get('/api/regions', (): RegionsResponse => REGIONS);
  done();
};
