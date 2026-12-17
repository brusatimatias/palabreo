import { DEFAULT_SETTINGS } from '@palabreo/shared';
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { getSettings, updateSettings } from '../../src/db/repositories/settings';
import { settings, streamers } from '../../src/db/schema';
import { describeWithDb, insertStreamer } from '../helpers/db';

describeWithDb('settings repository', (db) => {
  it('creates the row with the defaults on first read', async () => {
    const streamerId = await insertStreamer(db());
    expect(await getSettings(db(), streamerId)).toEqual(DEFAULT_SETTINGS);
    expect(await getSettings(db(), streamerId)).toEqual(DEFAULT_SETTINGS);
    expect(await db().select().from(settings)).toHaveLength(1);
  });

  it('survives concurrent first reads', async () => {
    const streamerId = await insertStreamer(db());
    const results = await Promise.all([1, 2, 3].map(() => getSettings(db(), streamerId)));
    for (const result of results) expect(result).toEqual(DEFAULT_SETTINGS);
  });

  it('applies a partial update, creating the row if needed', async () => {
    const streamerId = await insertStreamer(db());
    const updated = await updateSettings(db(), streamerId, {
      lockSeconds: 0,
      dictionaryRegion: 'rioplatense',
    });
    expect(updated).toEqual({
      ...DEFAULT_SETTINGS,
      lockSeconds: 0,
      dictionaryRegion: 'rioplatense',
    });

    const again = await updateSettings(db(), streamerId, { overlayLayout: 'compact' });
    expect(again).toEqual({ ...updated, overlayLayout: 'compact' });
    expect(await getSettings(db(), streamerId)).toEqual(again);
  });

  it('treats an empty patch as a read', async () => {
    const streamerId = await insertStreamer(db());
    await updateSettings(db(), streamerId, { goalPercent: 80 });
    expect(await updateSettings(db(), streamerId, {})).toEqual({
      ...DEFAULT_SETTINGS,
      goalPercent: 80,
    });
  });

  it('keeps each streamer separate', async () => {
    const first = await insertStreamer(db());
    const second = await insertStreamer(db());
    await updateSettings(db(), first, { soundEnabled: false });
    expect((await getSettings(db(), second)).soundEnabled).toBe(true);
  });

  it.each([
    ['roundSeconds', 59],
    ['roundSeconds', 301],
    ['goalPercent', 29],
    ['goalPercent', 101],
    ['lockSeconds', -1],
    ['lockSeconds', 61],
  ] as const)('the database rejects %s = %i (CHECK constraint)', async (field, value) => {
    const streamerId = await insertStreamer(db());
    await expect(updateSettings(db(), streamerId, { [field]: value })).rejects.toThrow();
  });

  it('is deleted with its streamer', async () => {
    const streamerId = await insertStreamer(db());
    await getSettings(db(), streamerId);
    await db().delete(streamers).where(eq(streamers.id, streamerId));
    expect(await db().select().from(settings)).toHaveLength(0);
  });
});
