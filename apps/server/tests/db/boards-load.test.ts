// Contract test between board generation and the server schema (packages/dictionary/src/
// load-boards.ts): the boards fit the migrated table, a rebuild keeps surviving boards' ids and
// their play history, and boards that are no longer generated go away.
import { loadBoards, readBoardSeeds, readWords } from '@palabreo/dictionary/load-boards';
import { ALL_REGIONS_MASK, regionBit } from '@palabreo/shared';
import { eq } from 'drizzle-orm';
import { expect, inject, it } from 'vitest';
import { markBoardPlayed } from '../../src/db/repositories/boards';
import { boards, playedBoards, words } from '../../src/db/schema';
import { describeWithDb, insertStreamer } from '../helpers/db';

const testDatabaseUrl = inject('testDatabaseUrl');
const url = () => {
  if (!testDatabaseUrl) throw new Error('No test database');
  return testDatabaseUrl;
};

const board = (seed: string, answers = [seed]) => ({
  seed,
  displayLetters: [...seed].sort().join(''),
  length: seed.length,
  answers: answers.map((normalized) => ({
    normalized,
    display: normalized,
    regions: ALL_REGIONS_MASK,
  })),
});

describeWithDb('dictionary boards load', (db) => {
  it('reads the words table', async () => {
    const rows = [
      { normalized: 'cancion', display: 'canción', regions: ALL_REGIONS_MASK, frequency: 43740 },
      { normalized: 'ñandu', display: 'ñandú', regions: regionBit('es_AR'), frequency: 0 },
    ];
    await db().insert(words).values(rows);

    expect(await readWords(url())).toEqual(expect.arrayContaining(rows));
  });

  it('inserts the boards with their answers as a JSON array', async () => {
    const camino = board('camino', ['ama', 'camino']);
    const result = await loadBoards(url(), [camino, board('pelota')]);

    expect(result).toMatchObject({ inserted: 2, updated: 0, deleted: 0, rows: 2 });
    expect(result.tableSize).toMatch(/\d+ (bytes|kB|MB)/);
    const [row] = await db().select().from(boards).where(eq(boards.seed, 'camino'));
    expect(row).toMatchObject(camino);
  });

  it('keeps surviving boards and their history, updates changed ones, deletes the rest', async () => {
    await loadBoards(url(), [board('camino'), board('pelota'), board('naranja')]);
    const before = await db().select().from(boards);
    const idOf = (seed: string) => {
      const id = before.find((row) => row.seed === seed)?.id;
      if (id === undefined) throw new Error(`No board "${seed}"`);
      return id;
    };
    const streamerId = await insertStreamer(db());
    const playedAt = new Date('2026-12-17T12:00:00Z');
    await markBoardPlayed(db(), { streamerId, boardId: idOf('camino'), playedAt });
    await markBoardPlayed(db(), { streamerId, boardId: idOf('naranja'), playedAt });

    const result = await loadBoards(url(), [
      board('camino'),
      board('pelota', ['pelo', 'pelota']),
      board('ventana'),
    ]);

    expect(result).toMatchObject({ inserted: 1, updated: 1, deleted: 1, rows: 3 });
    const after = await db().select().from(boards);
    expect(after.find((row) => row.seed === 'camino')?.id).toBe(idOf('camino'));
    expect(after.find((row) => row.seed === 'pelota')?.answers).toHaveLength(2);
    expect(after.some((row) => row.seed === 'naranja')).toBe(false);
    // The deleted board's history goes with it; the surviving one's stays.
    expect(await db().select({ boardId: playedBoards.boardId }).from(playedBoards)).toEqual([
      { boardId: idOf('camino') },
    ]);
  });

  it('leaves unchanged boards alone', async () => {
    await loadBoards(url(), [board('camino'), board('pelota')]);
    expect(await loadBoards(url(), [board('camino'), board('pelota')])).toMatchObject({
      inserted: 0,
      updated: 0,
      deleted: 0,
      rows: 2,
    });
  });

  it('reads the stored seeds by letters', async () => {
    await loadBoards(url(), [board('camino'), board('pelota')]);
    expect(await readBoardSeeds(url())).toEqual(
      new Map([
        ['acimno', 'camino'],
        ['aelopt', 'pelota'],
      ]),
    );
  });

  it('refuses to empty the table or shrink it to less than half, unless allowed', async () => {
    await expect(loadBoards(url(), [])).rejects.toThrow(/No boards/);
    await loadBoards(url(), [board('camino'), board('pelota'), board('naranja')]);

    await expect(loadBoards(url(), [board('camino')])).rejects.toThrow(/--allow-shrink/);
    expect(await db().select().from(boards)).toHaveLength(3);

    const result = await loadBoards(url(), [board('camino')], { allowShrink: true });
    expect(result).toMatchObject({ deleted: 2, rows: 1 });
  });

  it('keeps the previous boards when the load fails', async () => {
    await loadBoards(url(), [board('camino')]);
    // A seed of 5 letters breaks the boards_length_range check after the delete step.
    await expect(loadBoards(url(), [board('pelota'), board('cinco')])).rejects.toThrow();

    expect((await db().select().from(boards)).map((row) => row.seed)).toEqual(['camino']);
  });
});
