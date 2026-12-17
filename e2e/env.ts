// Settings of the E2E run: its own server and Vite ports (so it never clashes with `pnpm dev`)
// and its own database, read from the environment or the repo's .env.
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export const SERVER_PORT = 3100;
export const WEB_PORT = 5180;
export const SERVER_URL = `http://localhost:${SERVER_PORT}`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;

const envFile = new URL('../.env', import.meta.url);

function fromEnvFile(name: string): string | undefined {
  if (!existsSync(envFile)) return undefined;
  return parseEnv(readFileSync(envFile, 'utf8'))[name];
}

/** The E2E database; the seed refuses anything that isn't a `*_e2e` database. */
export function e2eDatabaseUrl(): string {
  const url = process.env.E2E_DATABASE_URL || fromEnvFile('E2E_DATABASE_URL');
  if (!url) {
    throw new Error(
      'Set E2E_DATABASE_URL (see .env.example): the smoke test needs its own database.',
    );
  }
  return url;
}
