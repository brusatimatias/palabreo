// Board selection (§2 "Tablero", §6.4). The engine filters each candidate's answers by the
// channel's region profile and keeps the first one that stays within 15–40 answers.
import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import type { Database } from '../client';
import { boards, playedBoards } from '../schema';

export type Board = typeof boards.$inferSelect;

/** A channel doesn't get a board it played in this window, unless none is left (§2). */
export const BOARD_REPEAT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const DEFAULT_CANDIDATES = 50;

/**
 * Boards with a seed of `length` letters for a channel: those not played in the last 30 days
 * first, in random order, then the recently played ones as a fallback, least recent first. Returning the
 * fallback in the same list means a channel never runs out of boards, and a fresh board
 * that doesn't fit the region profile can be skipped in favor of the next one.
 */
export async function findBoardCandidates(
  db: Database,
  {
    streamerId,
    length,
    now,
    limit = DEFAULT_CANDIDATES,
  }: { streamerId: string; length: number; now: Date; limit?: number },
): Promise<Board[]> {
  const since = new Date(now.getTime() - BOARD_REPEAT_WINDOW_MS);
  const playedRecently = sql<boolean>`coalesce(${playedBoards.playedAt} > ${since.toISOString()}::timestamptz, false)`;

  return (
    db
      .select(getTableColumns(boards))
      .from(boards)
      .leftJoin(
        playedBoards,
        and(eq(playedBoards.boardId, boards.id), eq(playedBoards.streamerId, streamerId)),
      )
      .where(eq(boards.length, length))
      // Fresh boards first; then recent ones by date (fresh ones all get null there, so
      // random() shuffles them).
      .orderBy(
        playedRecently,
        sql`case when ${playedRecently} then ${playedBoards.playedAt} end`,
        sql`random()`,
      )
      .limit(limit)
  );
}

/** Records that a channel played a board (replaying one moves its date forward). */
export async function markBoardPlayed(
  db: Database,
  { streamerId, boardId, playedAt }: { streamerId: string; boardId: number; playedAt: Date },
): Promise<void> {
  await db
    .insert(playedBoards)
    .values({ streamerId, boardId, playedAt })
    .onConflictDoUpdate({
      target: [playedBoards.streamerId, playedBoards.boardId],
      set: { playedAt },
    });
}
