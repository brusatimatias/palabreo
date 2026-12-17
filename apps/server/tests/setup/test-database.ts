// Vitest global setup for the server project: migrates the integration-test database once
// per run and hands its URL to the test files (see tests/helpers/db.ts).
//
// The URL comes from TEST_DATABASE_URL: the repo's .env locally (the docker-compose
// database creates `palabreo_test`), the Postgres service in CI. Without it, the database
// tests are skipped locally but fail in CI, so they can't silently stop running there.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    testDatabaseUrl: string | null;
  }
}

const envFile = new URL('../../../../.env', import.meta.url);
const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

export default async function setup(project: TestProject): Promise<void> {
  const url = process.env.TEST_DATABASE_URL || readFromEnvFile('TEST_DATABASE_URL') || null;

  if (!url && process.env.CI) {
    throw new Error('TEST_DATABASE_URL must be set in CI: the database tests would not run.');
  }
  if (!url) {
    console.warn('TEST_DATABASE_URL is not set: skipping the database tests.');
  } else {
    // The tests empty every table: refuse anything that isn't clearly a test database.
    const name = new URL(url).pathname.slice(1);
    if (!name.endsWith('_test')) {
      throw new Error(`TEST_DATABASE_URL must point to a *_test database, not "${name}".`);
    }
    const client = postgres(url, { max: 1, onnotice: () => {} });
    try {
      await migrate(drizzle(client), { migrationsFolder });
    } finally {
      await client.end({ timeout: 5 });
    }
  }

  project.provide('testDatabaseUrl', url);
}

/** Reads one variable from the repo's .env without loading the rest into this process. */
function readFromEnvFile(name: string): string | undefined {
  if (!existsSync(envFile)) return undefined;
  return parseEnv(readFileSync(envFile, 'utf8'))[name];
}
