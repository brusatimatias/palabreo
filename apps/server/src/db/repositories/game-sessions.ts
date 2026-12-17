// Game sessions: basic stats per game and the per-level snapshot used to continue after a
// restart (§5.2, §12). Writes happen only at game start, level end and game end, never per
// chat message.
import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import type { RegionProfileId } from '@palabreo/shared';
import type { Database } from '../client';
import { gameSnapshotSchema, type GameSnapshot } from '../game-snapshot';
import { gameSessions } from '../schema';

export type GameStats = {
  maxLevel: number;
  totalWords: number;
  playersCount: number;
};

/**
 * Starts a new game. Any game of the streamer still open (one interrupted by a restart that
 * wasn't continued) is closed first, so there is at most one open game per streamer.
 */
export async function createGameSession(
  db: Database,
  {
    streamerId,
    region,
    startedAt,
  }: { streamerId: string; region: RegionProfileId; startedAt: Date },
): Promise<number> {
  return db.transaction(async (tx) => {
    await tx
      .update(gameSessions)
      .set({ endedAt: startedAt })
      .where(and(eq(gameSessions.streamerId, streamerId), isNull(gameSessions.endedAt)));
    const [row] = await tx
      .insert(gameSessions)
      .values({ streamerId, region, startedAt })
      .returning({ id: gameSessions.id });
    if (!row) throw new Error('Inserting a game session returned no row');
    return row.id;
  });
}

/** Saves the snapshot and stats at the end of a level. */
export async function saveLevelSnapshot(
  db: Database,
  id: number,
  { snapshot, ...stats }: GameStats & { snapshot: GameSnapshot },
): Promise<void> {
  await db
    .update(gameSessions)
    .set({ ...stats, snapshot })
    .where(eq(gameSessions.id, id));
}

/** Closes a game with its final stats; it can no longer be continued. */
export async function endGameSession(
  db: Database,
  id: number,
  { endedAt, ...stats }: GameStats & { endedAt: Date },
): Promise<void> {
  await db
    .update(gameSessions)
    .set({ ...stats, endedAt })
    .where(eq(gameSessions.id, id));
}

export type ResumableGame = { id: number; snapshot: GameSnapshot };

/**
 * The streamer's open game with a saved level, if any: the one the dashboard offers to
 * continue (§12). A snapshot written by an older, incompatible version counts as none.
 */
export async function findResumableGame(
  db: Database,
  streamerId: string,
): Promise<ResumableGame | null> {
  const [row] = await db
    .select({ id: gameSessions.id, snapshot: gameSessions.snapshot })
    .from(gameSessions)
    .where(
      and(
        eq(gameSessions.streamerId, streamerId),
        isNull(gameSessions.endedAt),
        isNotNull(gameSessions.snapshot),
      ),
    )
    .orderBy(desc(gameSessions.startedAt))
    .limit(1);
  if (!row) return null;

  const parsed = gameSnapshotSchema.safeParse(row.snapshot);
  return parsed.success ? { id: row.id, snapshot: parsed.data } : null;
}
