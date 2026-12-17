import { DEFAULT_SETTINGS } from '@palabreo/shared';
import { eq, sql } from 'drizzle-orm';
import { expect, it } from 'vitest';
import type { GameSnapshot } from '../../src/db/game-snapshot';
import {
  createGameSession,
  endGameSession,
  findResumableGame,
  saveLevelSnapshot,
} from '../../src/db/repositories/game-sessions';
import { gameSessions } from '../../src/db/schema';
import { describeWithDb, insertStreamer } from '../helpers/db';

const now = new Date('2026-12-17T12:00:00Z');
const later = (seconds: number) => new Date(now.getTime() + seconds * 1000);

const snapshotAt = (level: number): GameSnapshot => ({
  version: 1,
  level,
  region: 'rioplatense',
  settings: { ...DEFAULT_SETTINGS, dictionaryRegion: 'rioplatense' },
  ranking: [{ player: { userId: 'u-1', username: 'juli' }, points: 42, words: 5 }],
});

const stats = { maxLevel: 3, totalWords: 40, playersCount: 5 };

describeWithDb('game sessions repository', (db) => {
  it('creates an open game with the region and start time', async () => {
    const streamerId = await insertStreamer(db());
    const id = await createGameSession(db(), { streamerId, region: 'espana', startedAt: now });

    const [row] = await db().select().from(gameSessions).where(eq(gameSessions.id, id));
    expect(row).toMatchObject({
      streamerId,
      region: 'espana',
      startedAt: now,
      endedAt: null,
      maxLevel: 1,
      snapshot: null,
    });
  });

  it('offers nothing to continue until a level is saved', async () => {
    const streamerId = await insertStreamer(db());
    await createGameSession(db(), { streamerId, region: 'general', startedAt: now });
    expect(await findResumableGame(db(), streamerId)).toBeNull();
  });

  it('offers the last saved level of an open game', async () => {
    const streamerId = await insertStreamer(db());
    const id = await createGameSession(db(), { streamerId, region: 'general', startedAt: now });
    await saveLevelSnapshot(db(), id, { ...stats, snapshot: snapshotAt(2) });
    await saveLevelSnapshot(db(), id, { ...stats, snapshot: snapshotAt(3) });

    expect(await findResumableGame(db(), streamerId)).toEqual({ id, snapshot: snapshotAt(3) });
    const [row] = await db().select().from(gameSessions).where(eq(gameSessions.id, id));
    expect(row).toMatchObject(stats);
  });

  it('starting a new game closes the open one', async () => {
    const streamerId = await insertStreamer(db());
    const first = await createGameSession(db(), { streamerId, region: 'general', startedAt: now });
    await saveLevelSnapshot(db(), first, { ...stats, snapshot: snapshotAt(4) });

    const second = await createGameSession(db(), {
      streamerId,
      region: 'general',
      startedAt: later(60),
    });

    expect(await findResumableGame(db(), streamerId)).toBeNull();
    const rows = await db().select().from(gameSessions).orderBy(gameSessions.id);
    expect(rows.map((row) => [row.id, row.endedAt])).toEqual([
      [first, later(60)],
      [second, null],
    ]);
  });

  it('the database refuses a second open game for the same streamer', async () => {
    const streamerId = await insertStreamer(db());
    await createGameSession(db(), { streamerId, region: 'general', startedAt: now });
    await expect(
      db()
        .insert(gameSessions)
        .values({ streamerId, region: 'general', startedAt: later(1) }),
    ).rejects.toThrow();
  });

  it("doesn't close other streamers' games", async () => {
    const streamerId = await insertStreamer(db());
    const other = await insertStreamer(db());
    const theirs = await createGameSession(db(), {
      streamerId: other,
      region: 'general',
      startedAt: now,
    });
    await saveLevelSnapshot(db(), theirs, { ...stats, snapshot: snapshotAt(2) });

    await createGameSession(db(), { streamerId, region: 'general', startedAt: later(1) });

    expect((await findResumableGame(db(), other))?.id).toBe(theirs);
  });

  it('an ended game can no longer be continued', async () => {
    const streamerId = await insertStreamer(db());
    const id = await createGameSession(db(), { streamerId, region: 'general', startedAt: now });
    await saveLevelSnapshot(db(), id, { ...stats, snapshot: snapshotAt(2) });
    await endGameSession(db(), id, {
      endedAt: later(300),
      maxLevel: 2,
      totalWords: 30,
      playersCount: 4,
    });

    expect(await findResumableGame(db(), streamerId)).toBeNull();
    const [row] = await db().select().from(gameSessions).where(eq(gameSessions.id, id));
    expect(row).toMatchObject({
      endedAt: later(300),
      maxLevel: 2,
      totalWords: 30,
      playersCount: 4,
    });
  });

  it('ignores a snapshot written in an incompatible format', async () => {
    const streamerId = await insertStreamer(db());
    const id = await createGameSession(db(), { streamerId, region: 'general', startedAt: now });
    await db()
      .update(gameSessions)
      .set({ snapshot: sql`'{"version": 0, "level": "three"}'::jsonb` })
      .where(eq(gameSessions.id, id));

    expect(await findResumableGame(db(), streamerId)).toBeNull();
  });
});
