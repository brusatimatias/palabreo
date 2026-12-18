// Shape of `game_sessions.snapshot` (§6.1, §12): saved at the end of each level so a game
// can continue after a server restart. Parsed with Zod when read back, since it outlives
// the code that wrote it; bump `version` when the shape changes.
import { rankingEntrySchema, regionProfileIdSchema, settingsSchema } from '@palabreo/shared';
import { z } from 'zod';

export const gameSnapshotSchema = z.object({
  version: z.literal(1),
  /** Level to continue from. */
  level: z.number().int().min(1),
  region: regionProfileIdSchema,
  settings: settingsSchema,
  ranking: z.array(rankingEntrySchema),
});

export type GameSnapshot = z.infer<typeof gameSnapshotSchema>;
