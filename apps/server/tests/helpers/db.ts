// Helpers for tests that hit the integration-test database (migrated by tests/setup).
import { sql } from 'drizzle-orm';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, inject } from 'vitest';
import { createDb, type Database } from '../../src/db/client';
import { streamers } from '../../src/db/schema';

const url = inject('testDatabaseUrl');

// Advisory lock key shared by every database test file. Files of one run already go one at a
// time (fileParallelism: false), but another Vitest process (the stop hook, the editor's
// Vitest extension) may hit the same database at once: the lock makes them wait instead of
// truncating each other's data.
const TEST_DATABASE_LOCK = 7_204_201;

/**
 * `describe` for database tests: skipped when there is no test database (locally, without
 * TEST_DATABASE_URL). Gives a client and empties every table before each test.
 */
export function describeWithDb(name: string, body: (db: () => Database) => void): void {
  describe.skipIf(!url)(name, () => {
    let db: Database | undefined;
    const getDb = () => {
      if (!url) throw new Error('No test database');
      db ??= createDb(url);
      return db;
    };

    // A dedicated single connection, since an advisory lock belongs to the session holding it.
    let lockClient: postgres.Sql | undefined;

    beforeAll(async () => {
      if (!url) return;
      lockClient = postgres(url, { max: 1, onnotice: () => {} });
      await lockClient`select pg_advisory_lock(${TEST_DATABASE_LOCK})`;
    }, 60_000);

    beforeEach(async () => {
      // Every table of the app's schema (not the migrations journal, which lives in `drizzle`).
      await getDb().execute(sql`
        do $$ begin
          execute (
            select 'truncate ' || string_agg(format('%I', tablename), ', ') || ' restart identity cascade'
            from pg_tables where schemaname = 'public'
          );
        end $$
      `);
    });

    afterAll(async () => {
      await db?.$client.end({ timeout: 5 });
      // Ending the session releases the lock.
      await lockClient?.end({ timeout: 5 });
    });

    body(getDb);
  });
}

let streamerCount = 0;

/** Inserts a `dev` streamer and returns its id. */
export async function insertStreamer(db: Database): Promise<string> {
  streamerCount += 1;
  const [row] = await db
    .insert(streamers)
    .values({
      platform: 'dev',
      platformUserId: `user-${streamerCount}`,
      login: `dev${streamerCount}`,
      displayName: `Dev ${streamerCount}`,
      overlayToken: `overlay-token-${streamerCount}`,
    })
    .returning({ id: streamers.id });
  if (!row) throw new Error('Inserting a streamer returned no row');
  return row.id;
}
