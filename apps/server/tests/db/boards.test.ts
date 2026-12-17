import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import {
  BOARD_REPEAT_WINDOW_MS,
  findBoardCandidates,
  markBoardPlayed,
} from '../../src/db/repositories/boards';
import { boards, playedBoards } from '../../src/db/schema';
import { describeWithDb, insertStreamer } from '../helpers/db';
import type { Database } from '../../src/db/client';

const DAY_MS = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-17T12:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);

/** Inserts boards and returns a lookup from seed to board id. */
async function insertBoards(db: Database, seeds: string[]): Promise<(seed: string) => number> {
  const rows = await db
    .insert(boards)
    .values(
      seeds.map((seed) => ({
        seed,
        displayLetters: seed,
        length: seed.length,
        answers: [{ normalized: seed, display: seed, regions: 1 }],
        difficulty: seed.length,
      })),
    )
    .returning({ id: boards.id, seed: boards.seed });
  const ids = new Map(rows.map((row) => [row.seed, row.id]));
  return (seed) => {
    const id = ids.get(seed);
    if (id === undefined) throw new Error(`No board "${seed}"`);
    return id;
  };
}

const seedsOf = (candidates: { seed: string }[]) => candidates.map((board) => board.seed);

describeWithDb('boards repository', (db) => {
  it('returns only boards of the requested length, with their answers', async () => {
    const streamerId = await insertStreamer(db());
    await insertBoards(db(), ['cancion', 'caminar', 'pelota', 'naranjas']);

    const candidates = await findBoardCandidates(db(), { streamerId, length: 7, now });
    expect(seedsOf(candidates).sort()).toEqual(['caminar', 'cancion']);
    expect(candidates[0]?.answers).toHaveLength(1);
    expect(await findBoardCandidates(db(), { streamerId, length: 9, now })).toEqual([]);
  });

  it('puts boards played in the last 30 days last', async () => {
    const streamerId = await insertStreamer(db());
    const boardId = await insertBoards(db(), ['ayerxx', 'viejox', 'nuncax', 'otroxx']);
    await markBoardPlayed(db(), { streamerId, boardId: boardId('ayerxx'), playedAt: ago(DAY_MS) });
    await markBoardPlayed(db(), {
      streamerId,
      boardId: boardId('viejox'),
      playedAt: ago(BOARD_REPEAT_WINDOW_MS + DAY_MS),
    });

    for (let run = 0; run < 5; run++) {
      const seeds = seedsOf(await findBoardCandidates(db(), { streamerId, length: 6, now }));
      expect(seeds).toHaveLength(4);
      expect(seeds.at(-1)).toBe('ayerxx');
      expect(seeds.slice(0, 3).sort()).toEqual(['nuncax', 'otroxx', 'viejox']);
    }
  });

  it('offers the least recently played first when all were played recently', async () => {
    const streamerId = await insertStreamer(db());
    const boardId = await insertBoards(db(), ['hoyxxx', 'semana', 'mesxxx']);
    await markBoardPlayed(db(), { streamerId, boardId: boardId('hoyxxx'), playedAt: now });
    await markBoardPlayed(db(), {
      streamerId,
      boardId: boardId('semana'),
      playedAt: ago(7 * DAY_MS),
    });
    await markBoardPlayed(db(), {
      streamerId,
      boardId: boardId('mesxxx'),
      playedAt: ago(29 * DAY_MS),
    });

    const seeds = seedsOf(await findBoardCandidates(db(), { streamerId, length: 6, now }));
    expect(seeds).toEqual(['mesxxx', 'semana', 'hoyxxx']);
  });

  it('still returns boards when all were played recently', async () => {
    const streamerId = await insertStreamer(db());
    const boardId = await insertBoards(db(), ['unoxxx', 'dosxxx']);
    for (const seed of ['unoxxx', 'dosxxx']) {
      await markBoardPlayed(db(), { streamerId, boardId: boardId(seed), playedAt: ago(DAY_MS) });
    }
    expect(await findBoardCandidates(db(), { streamerId, length: 6, now })).toHaveLength(2);
  });

  it("ignores other streamers' history", async () => {
    const streamerId = await insertStreamer(db());
    const other = await insertStreamer(db());
    const boardId = await insertBoards(db(), ['ajenox', 'propio']);
    await markBoardPlayed(db(), { streamerId: other, boardId: boardId('ajenox'), playedAt: now });
    await markBoardPlayed(db(), { streamerId, boardId: boardId('propio'), playedAt: now });

    for (let run = 0; run < 3; run++) {
      const seeds = seedsOf(await findBoardCandidates(db(), { streamerId, length: 6, now }));
      expect(seeds).toEqual(['ajenox', 'propio']);
    }
  });

  it('respects the limit', async () => {
    const streamerId = await insertStreamer(db());
    await insertBoards(db(), ['aaaaaa', 'bbbbbb', 'cccccc', 'dddddd']);
    expect(await findBoardCandidates(db(), { streamerId, length: 6, now, limit: 2 })).toHaveLength(
      2,
    );
  });

  it('replaying a board moves its date forward instead of adding a row', async () => {
    const streamerId = await insertStreamer(db());
    const boardId = (await insertBoards(db(), ['repite']))('repite');
    await markBoardPlayed(db(), { streamerId, boardId, playedAt: ago(40 * DAY_MS) });
    await markBoardPlayed(db(), { streamerId, boardId, playedAt: now });

    const rows = await db().select().from(playedBoards).where(eq(playedBoards.boardId, boardId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.playedAt).toEqual(now);
  });
});
