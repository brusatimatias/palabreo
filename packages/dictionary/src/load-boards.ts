// Database side of board generation (§6.4): read `words` and replace `boards`, over the direct
// (unpooled) connection, in one transaction (§12).
//
// Boards are upserted by seed instead of truncated: `played_boards` points at board ids, so a
// board that survives a rebuild keeps its id and every channel's 30-day history (§2). Boards
// that are no longer generated are deleted, and their history goes with them (cascade).
import postgres from 'postgres';
import type { BoardRecord } from './boards';
import type { WordRecord } from './select';

/** Rows per INSERT into the staging table: well under Postgres' 65 535 parameters. */
const INSERT_BATCH = 1000;

export type BoardsLoadResult = {
  inserted: number;
  /** Boards whose letters or answers changed; the rest were left untouched. */
  updated: number;
  deleted: number;
  rows: number;
  tableSize: string;
};

function connect(databaseUrl: string) {
  // One session; Neon may take a few seconds to wake up (§12).
  return postgres(databaseUrl, { max: 1, connect_timeout: 10, onnotice: () => {} });
}

async function assertTable(sql: postgres.Sql, table: 'words' | 'boards'): Promise<void> {
  const [row] = await sql<
    { exists: boolean }[]
  >`select to_regclass(${`public.${table}`}) is not null as exists`;
  if (!row?.exists) {
    throw new Error(
      `There is no \`${table}\` table: run \`pnpm --filter server db:migrate\` first.`,
    );
  }
}

export async function readWords(databaseUrl: string): Promise<WordRecord[]> {
  const sql = connect(databaseUrl);
  try {
    await assertTable(sql, 'words');
    return await sql<WordRecord[]>`
      select normalized, display, regions, frequency from words
    `;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Letters → seed of every stored board, so a rebuild can keep each board's seed (buildBoards). */
export async function readBoardSeeds(databaseUrl: string): Promise<Map<string, string>> {
  const sql = connect(databaseUrl);
  try {
    await assertTable(sql, 'boards');
    const rows = await sql<{ displayLetters: string; seed: string }[]>`
      select display_letters as "displayLetters", seed from boards
    `;
    return new Map(rows.map((row) => [row.displayLetters, row.seed]));
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export type LoadBoardsOptions = {
  /**
   * Allow the new set to be less than half of the stored one. Off by default: deleting boards
   * also deletes their play history, so a thin result (a bad `load-words` run) must not wipe it.
   */
  allowShrink?: boolean;
};

export async function loadBoards(
  databaseUrl: string,
  boards: readonly BoardRecord[],
  { allowShrink = false }: LoadBoardsOptions = {},
): Promise<BoardsLoadResult> {
  if (boards.length === 0) throw new Error('No boards to load: refusing to empty the table.');
  const sql = connect(databaseUrl);
  try {
    await assertTable(sql, 'boards');

    const counts = await sql.begin(async (tx) => {
      const [current] = await tx<{ rows: number }[]>`select count(*)::int as rows from boards`;
      if (!allowShrink && current && boards.length < current.rows / 2) {
        throw new Error(
          `${boards.length} boards would replace ${current.rows}: run with --allow-shrink ` +
            'if that is intended (deleted boards lose their play history).',
        );
      }

      await tx`
        create temp table new_boards (
          seed text primary key,
          display_letters text not null,
          length smallint not null,
          answers jsonb not null
        ) on commit drop
      `;
      for (let start = 0; start < boards.length; start += INSERT_BATCH) {
        const rows = boards.slice(start, start + INSERT_BATCH).map((board) => ({
          seed: board.seed,
          display_letters: board.displayLetters,
          length: board.length,
          answers: tx.json(board.answers),
        }));
        await tx`insert into new_boards ${tx(rows)}`;
      }

      const deleted = await tx`
        delete from boards where seed not in (select seed from new_boards)
      `;
      // Unchanged boards are skipped (and not returned). xmax = 0 only on freshly inserted rows,
      // which tells inserts from updates in one statement; it relies on a Postgres internal
      // (the system column xmax), covered by the contract test in apps/server.
      const upserted = await tx<{ inserted: boolean }[]>`
        insert into boards (seed, display_letters, length, answers)
        select seed, display_letters, length, answers from new_boards
        on conflict (seed) do update set
          display_letters = excluded.display_letters,
          length = excluded.length,
          answers = excluded.answers
        where (boards.display_letters, boards.length, boards.answers)
          is distinct from (excluded.display_letters, excluded.length, excluded.answers)
        returning (xmax = 0) as inserted
      `;
      const inserted = upserted.filter((row) => row.inserted).length;
      return { inserted, updated: upserted.length - inserted, deleted: deleted.count };
    });

    const [stats] = await sql<{ rows: number; size: string }[]>`
      select count(*)::int as rows, pg_size_pretty(pg_total_relation_size('boards')) as size
      from boards
    `;
    if (!stats) throw new Error('Could not read back the boards table');
    return { ...counts, rows: stats.rows, tableSize: stats.size };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
