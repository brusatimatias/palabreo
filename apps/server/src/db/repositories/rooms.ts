// Online rooms (§13). A room is a channel: its row in `streamers` (`platform = 'room'`) is what
// settings, games and played boards hang from, and deleting it deletes all of the room (§13.7).
import { and, asc, eq, inArray, lt, notInArray } from 'drizzle-orm';
import type { Database } from '../client';
import { gameSessions, rooms, settings, streamers } from '../schema';

export type Room = typeof rooms.$inferSelect;

/**
 * Creates a room with its streamer row and default settings, in one transaction. Null when the
 * code is already taken, so the caller can draw another one.
 */
export async function createRoom(
  db: Database,
  { code, hostName }: { code: string; hostName: string },
  now: Date,
): Promise<Room | null> {
  return db.transaction(async (tx) => {
    const [streamer] = await tx
      .insert(streamers)
      .values({
        platform: 'room',
        platformUserId: code,
        login: code,
        displayName: hostName,
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: streamers.id });
    if (!streamer) return null;

    // The streamer row's unique (platform, platformUserId) already caught a taken code, so a
    // clash here would be a bug: let it throw and roll the transaction back.
    const [room] = await tx
      .insert(rooms)
      .values({ streamerId: streamer.id, code, createdAt: now, lastActiveAt: now })
      .returning();
    if (!room) throw new Error('Inserting a room returned no row');
    await tx.insert(settings).values({ streamerId: streamer.id });
    return room;
  });
}

export async function findRoomByCode(db: Database, code: string): Promise<Room | null> {
  const [row] = await db.select().from(rooms).where(eq(rooms.code, code));
  return row ?? null;
}

/** Records activity: the room expires counting from the last one (§13.7). */
export async function touchRoom(db: Database, streamerId: string, now: Date): Promise<void> {
  await db.update(rooms).set({ lastActiveAt: now }).where(eq(rooms.streamerId, streamerId));
}

/**
 * Records activity from the room's game: its start and each level's end (§13.7). Does nothing
 * for a streamer's game, which has no room row.
 */
export async function touchRoomOfGameSession(
  db: Database,
  sessionId: number,
  now: Date,
): Promise<void> {
  await db
    .update(rooms)
    .set({ lastActiveAt: now })
    .where(
      inArray(
        rooms.streamerId,
        db
          .select({ id: gameSessions.streamerId })
          .from(gameSessions)
          .where(eq(gameSessions.id, sessionId)),
      ),
    );
}

/** Deletes a room and, by cascade, everything of it. */
export async function deleteRoom(db: Database, streamerId: string): Promise<void> {
  await db
    .delete(streamers)
    .where(and(eq(streamers.id, streamerId), eq(streamers.platform, 'room')));
}

/**
 * Deletes up to `limit` rooms inactive since before `before`, oldest first, except those in
 * `keep` (rooms with a game or pages in memory, §13.7). Returns the deleted rooms' ids.
 */
export async function deleteExpiredRooms(
  db: Database,
  { before, keep, limit }: { before: Date; keep: readonly string[]; limit: number },
): Promise<string[]> {
  const expired = db
    .select({ id: rooms.streamerId })
    .from(rooms)
    .where(
      keep.length > 0
        ? and(lt(rooms.lastActiveAt, before), notInArray(rooms.streamerId, [...keep]))
        : lt(rooms.lastActiveAt, before),
    )
    .orderBy(asc(rooms.lastActiveAt))
    .limit(limit);
  const deleted = await db
    .delete(streamers)
    .where(and(inArray(streamers.id, expired), eq(streamers.platform, 'room')))
    .returning({ id: streamers.id });
  return deleted.map(({ id }) => id);
}
