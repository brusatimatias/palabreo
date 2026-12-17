// Prepares the E2E database (the Playwright server command runs it before booting): applies the migrations,
// empties every table of the app's schema and inserts the fixture boards of
// e2e/fixtures/board.json. Refuses any database whose name doesn't end in `_e2e`.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ALL_REGIONS_MASK } from '@palabreo/shared';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createDb } from '../src/db/client';
import { boards } from '../src/db/schema';

type FixtureBoard = { seeds: string[]; answers: { normalized: string; display: string }[] };

const url = process.env.E2E_DATABASE_URL;
if (!url) throw new Error('e2e-seed: set E2E_DATABASE_URL.');
const name = new URL(url).pathname.slice(1);
if (!name.endsWith('_e2e')) {
  throw new Error(`e2e-seed: E2E_DATABASE_URL must point to a *_e2e database, not "${name}".`);
}

const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));
const fixture = JSON.parse(
  readFileSync(new URL('../../../e2e/fixtures/board.json', import.meta.url), 'utf8'),
) as FixtureBoard;

// The app's client: same snake_case column mapping as the schema.
const db = createDb(url);
try {
  await migrate(db, { migrationsFolder });
  await db.execute(sql`
    do $$ begin
      execute (
        select 'truncate ' || string_agg(format('%I', tablename), ', ') || ' restart identity cascade'
        from pg_tables where schemaname = 'public'
      );
    end $$
  `);
  await db.insert(boards).values(
    fixture.seeds.map((seed) => ({
      seed,
      displayLetters: [...seed].sort().join(''),
      length: seed.length,
      answers: fixture.answers.map((answer) => ({ ...answer, regions: ALL_REGIONS_MASK })),
    })),
  );
  console.log(
    `e2e-seed: ${name} migrated, emptied and seeded with ${fixture.seeds.length} boards.`,
  );
} finally {
  await db.$client.end({ timeout: 5 });
}
