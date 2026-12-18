// Step 8 of the pipeline (§6.3): load the selected words into the `words` table, over the
// direct (unpooled) connection, since COPY and a long transaction need a real session (§12).
//
// The table is replaced as a whole inside one transaction: TRUNCATE + COPY. If anything fails
// the previous contents stay, and no other table references `words` (boards keep their own
// copy of the answers), so emptying it is safe.
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import postgres from 'postgres';
import type { WordRecord } from './select';

/** Columns written, in COPY order; they must match `words` in apps/server/src/db/schema.ts. */
export const WORD_COLUMNS = ['normalized', 'display', 'regions', 'frequency'] as const;

/**
 * One COPY text-format line. The pipeline's words only hold Spanish letters (acceptForm), so
 * nothing needs escaping; anything that would (tab, newline, backslash) is refused rather
 * than silently corrupting the load.
 */
export function toCopyLine(word: WordRecord): string {
  if (/[\t\n\r\\]/.test(word.normalized + word.display)) {
    throw new Error(`Word "${word.normalized}" contains a character COPY would need escaped`);
  }
  return `${word.normalized}\t${word.display}\t${word.regions}\t${word.frequency}\n`;
}

export type LoadResult = { rows: number; tableSize: string };

export async function loadWords(databaseUrl: string, words: WordRecord[]): Promise<LoadResult> {
  // One session for the whole load; Neon may take a few seconds to wake up (§12).
  const sql = postgres(databaseUrl, { max: 1, connect_timeout: 10, onnotice: () => {} });
  try {
    const [table] = await sql<
      { exists: boolean }[]
    >`select to_regclass('public.words') is not null as exists`;
    if (!table?.exists) {
      throw new Error('There is no `words` table: run `pnpm --filter server db:migrate` first.');
    }

    await sql.begin(async (tx) => {
      await tx`truncate words restart identity`;
      const copy = await tx`copy words (${tx(WORD_COLUMNS)}) from stdin`.writable();
      await pipeline(Readable.from(words.map(toCopyLine)), copy);
    });

    const [stats] = await sql<{ rows: number; size: string }[]>`
      select count(*)::int as rows, pg_size_pretty(pg_total_relation_size('words')) as size
      from words
    `;
    if (!stats) throw new Error('Could not read back the words table');
    return { rows: stats.rows, tableSize: stats.size };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
