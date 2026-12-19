// Rooms repository (§6.1, §13.7) on the test database: a room is a `streamers` row plus its
// `rooms` row, and deleting it takes everything of it.
import { DEFAULT_SETTINGS } from '@palabreo/shared';
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { markBoardPlayed } from '../../src/db/repositories/boards';
import { createGameSession } from '../../src/db/repositories/game-sessions';
import {
  createRoom,
  deleteExpiredRooms,
  deleteRoom,
  findRoomByCode,
  touchRoom,
  touchRoomOfGameSession,
} from '../../src/db/repositories/rooms';
import { getSettings } from '../../src/db/repositories/settings';
import {
  boards,
  gameSessions,
  playedBoards,
  rooms,
  settings,
  streamers,
} from '../../src/db/schema';
import { insertPlayableBoards } from '../helpers/app';
import { describeWithDb, insertStreamer } from '../helpers/db';

const NOW = new Date('2026-12-19T12:00:00Z');
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

describeWithDb('rooms repository', (db) => {
  async function room(code: string, lastActiveAt = NOW) {
    const created = await createRoom(db(), { code, hostName: 'Juli' }, lastActiveAt);
    if (!created) throw new Error('code taken');
    return created;
  }

  it('creates the streamer row, the room and default settings', async () => {
    const created = await room('K7Q2M9XD');
    expect(created).toMatchObject({
      code: 'K7Q2M9XD',
      createdAt: NOW,
      lastActiveAt: NOW,
    });
    const [streamer] = await db()
      .select()
      .from(streamers)
      .where(eq(streamers.id, created.streamerId));
    expect(streamer).toMatchObject({
      platform: 'room',
      platformUserId: 'K7Q2M9XD',
      login: 'K7Q2M9XD',
      displayName: 'Juli',
      accessToken: null,
      refreshToken: null,
    });
    expect(await getSettings(db(), created.streamerId)).toEqual(DEFAULT_SETTINGS);
    expect(await findRoomByCode(db(), 'K7Q2M9XD')).toEqual(created);
    expect(await findRoomByCode(db(), 'AAAA1111')).toBeNull();
  });

  it('answers null for a taken code and leaves nothing behind', async () => {
    await room('K7Q2M9XD');
    expect(await createRoom(db(), { code: 'K7Q2M9XD', hostName: 'Tomi' }, NOW)).toBeNull();
    expect(await db().select().from(streamers)).toHaveLength(1);
    expect(await db().select().from(settings)).toHaveLength(1);
  });

  it('records activity directly and from the room game', async () => {
    const { streamerId } = await room('K7Q2M9XD', hoursAgo(5));
    await touchRoom(db(), streamerId, hoursAgo(3));
    expect((await findRoomByCode(db(), 'K7Q2M9XD'))?.lastActiveAt).toEqual(hoursAgo(3));

    const sessionId = await createGameSession(db(), {
      streamerId,
      region: 'general',
      startedAt: hoursAgo(1),
    });
    await touchRoomOfGameSession(db(), sessionId, NOW);
    expect((await findRoomByCode(db(), 'K7Q2M9XD'))?.lastActiveAt).toEqual(NOW);
  });

  it("touching a streamer's game session changes no room", async () => {
    await room('K7Q2M9XD', hoursAgo(5));
    const streamerId = await insertStreamer(db());
    const sessionId = await createGameSession(db(), {
      streamerId,
      region: 'general',
      startedAt: NOW,
    });
    await touchRoomOfGameSession(db(), sessionId, NOW);
    expect((await findRoomByCode(db(), 'K7Q2M9XD'))?.lastActiveAt).toEqual(hoursAgo(5));
  });

  it('deletes a room with everything of it, and never a streamer', async () => {
    await insertPlayableBoards(db());
    const [board] = await db().select().from(boards);
    const { streamerId } = await room('K7Q2M9XD');
    await createGameSession(db(), { streamerId, region: 'general', startedAt: NOW });
    await markBoardPlayed(db(), { streamerId, boardId: board!.id, playedAt: NOW });
    const streamer = await insertStreamer(db());

    await deleteRoom(db(), streamerId);
    await deleteRoom(db(), streamer);
    expect(await db().select().from(rooms)).toEqual([]);
    expect(await db().select().from(settings)).toEqual([]);
    expect(await db().select().from(gameSessions)).toEqual([]);
    expect(await db().select().from(playedBoards)).toEqual([]);
    expect((await db().select().from(streamers)).map((row) => row.id)).toEqual([streamer]);
    // Boards belong to everyone.
    expect(await db().select().from(boards)).toHaveLength(2);
  });

  it('deletes expired rooms oldest first, up to the limit, skipping the ones to keep', async () => {
    const oldest = await room('AAAA0001', hoursAgo(50));
    const kept = await room('AAAA0002', hoursAgo(40));
    const older = await room('AAAA0003', hoursAgo(30));
    const old = await room('AAAA0004', hoursAgo(26));
    await room('AAAA0005', hoursAgo(2));
    const streamer = await insertStreamer(db());

    const before = hoursAgo(24);
    const first = await deleteExpiredRooms(db(), { before, keep: [kept.streamerId], limit: 2 });
    expect(first).toEqual([oldest.streamerId, older.streamerId]);
    expect(await deleteExpiredRooms(db(), { before, keep: [kept.streamerId], limit: 2 })).toEqual([
      old.streamerId,
    ]);
    expect(await deleteExpiredRooms(db(), { before, keep: [], limit: 100 })).toEqual([
      kept.streamerId,
    ]);
    expect((await db().select().from(rooms)).map((row) => row.code)).toEqual(['AAAA0005']);
    expect(await db().select().from(streamers)).toHaveLength(2);
    expect((await db().select().from(streamers).where(eq(streamers.id, streamer))).length).toBe(1);
  });
});
