// Applies the pending Drizzle migrations in ./drizzle. Runs at the end of
// Render's build command (pre-deploy commands are paid-only, docs/SPEC.md §12)
// and locally with `pnpm --filter server db:migrate`.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

// Migrations need a session (locks, long transactions): Neon's direct endpoint,
// never the PgBouncer pooler. Locally both URLs point to the same database.
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  console.error('db:migrate: set DATABASE_URL_UNPOOLED or DATABASE_URL.');
  process.exit(1);
}

if (!existsSync(`${migrationsFolder}/meta/_journal.json`)) {
  console.log('db:migrate: no migrations yet, nothing to do.');
  process.exit(0);
}

async function run(attempt: number): Promise<void> {
  // max: 1 → a single session for the whole migration. Neon may need a few
  // seconds to wake from suspension: 10 s timeout and one retry (§12).
  const client = postgres(url!, { max: 1, connect_timeout: 10, onnotice: () => {} });
  try {
    await migrate(drizzle(client), { migrationsFolder });
    console.log('db:migrate: migrations applied.');
  } catch (error) {
    if (attempt === 1 && isConnectionError(error)) {
      console.warn('db:migrate: connection failed, retrying once…');
      await client.end({ timeout: 5 });
      return run(2);
    }
    throw error;
  } finally {
    await client.end({ timeout: 5 });
  }
}

function isConnectionError(error: unknown): boolean {
  const code = (error as { code?: string }).code;
  return code === 'CONNECT_TIMEOUT' || code === 'ECONNREFUSED' || code === 'ECONNRESET';
}

await run(1);
