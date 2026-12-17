// Contract test between the dictionary pipeline and the server schema: the pipeline's COPY
// must fit the migrated `words` table (packages/dictionary/src/load.ts).
import { loadWords } from '@palabreo/dictionary/load';
import { expect, inject, it } from 'vitest';
import { words } from '../../src/db/schema';
import { describeWithDb } from '../helpers/db';

const testDatabaseUrl = inject('testDatabaseUrl');
const url = () => {
  if (!testDatabaseUrl) throw new Error('No test database');
  return testDatabaseUrl;
};

const cancion = { normalized: 'cancion', display: 'canción', regions: 2097151, frequency: 43740 };
const records = [
  cancion,
  { normalized: 'queres', display: 'querés', regions: 1030126, frequency: 3856 },
  { normalized: 'ñandu', display: 'ñandú', regions: 2, frequency: 0 },
];

describeWithDb('dictionary words load', (db) => {
  it('loads the rows into words and reports them', async () => {
    const result = await loadWords(url(), records);

    expect(result.rows).toBe(3);
    expect(result.tableSize).toMatch(/\d+ (bytes|kB|MB)/);
    const rows = await db().select().from(words).orderBy(words.id);
    expect(rows).toEqual(records.map((record, index) => ({ id: index + 1, ...record })));
  });

  it('replaces the previous contents instead of appending', async () => {
    await loadWords(url(), records);
    const result = await loadWords(url(), [cancion]);

    expect(result.rows).toBe(1);
    expect(await db().select().from(words)).toEqual([{ id: 1, ...cancion }]);
  });

  it('keeps the previous contents when the load fails', async () => {
    await loadWords(url(), records);
    // A duplicate normalized word violates the unique constraint in the middle of the COPY.
    await expect(loadWords(url(), [cancion, cancion])).rejects.toThrow();

    expect(await db().select().from(words)).toHaveLength(3);
  });
});
