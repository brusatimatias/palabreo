// Streamer settings (§6.1, §7.9). Input is validated with the Zod schemas from `shared`
// before it gets here; the table's CHECK constraints are the last line of defense.
import type { Settings, SettingsPatch } from '@palabreo/shared';
import { eq } from 'drizzle-orm';
import type { Database } from '../client';
import { settings } from '../schema';

type SettingsRow = typeof settings.$inferSelect;

function toSettings(row: SettingsRow): Settings {
  return {
    roundSeconds: row.roundSeconds,
    goalPercent: row.goalPercent,
    lockSeconds: row.lockSeconds,
    dictionaryRegion: row.dictionaryRegion,
    overlayLayout: row.overlayLayout,
    soundEnabled: row.soundEnabled,
  };
}

async function selectSettings(db: Database, streamerId: string): Promise<SettingsRow | undefined> {
  const [row] = await db.select().from(settings).where(eq(settings.streamerId, streamerId));
  return row;
}

/** The streamer's settings; creates the row with the defaults the first time. */
export async function getSettings(db: Database, streamerId: string): Promise<Settings> {
  const existing = await selectSettings(db, streamerId);
  if (existing) return toSettings(existing);

  const [created] = await db
    .insert(settings)
    .values({ streamerId })
    // A concurrent request may have created it in between: then this inserts and returns
    // nothing, and the select below reads the row the other request wrote.
    .onConflictDoNothing()
    .returning();
  const row = created ?? (await selectSettings(db, streamerId));
  if (!row) throw new Error(`No settings for streamer ${streamerId}`);
  return toSettings(row);
}

/** Applies a partial change and returns the resulting settings. */
export async function updateSettings(
  db: Database,
  streamerId: string,
  patch: SettingsPatch,
): Promise<Settings> {
  const changes = Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  ) as SettingsPatch;
  if (Object.keys(changes).length === 0) return getSettings(db, streamerId);

  const [row] = await db
    .insert(settings)
    .values({ streamerId, ...changes })
    .onConflictDoUpdate({ target: settings.streamerId, set: changes })
    .returning();
  if (!row) throw new Error('Upserting settings returned no row');
  return toSettings(row);
}
