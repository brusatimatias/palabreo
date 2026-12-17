import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

export type Database = ReturnType<typeof createDb>;

// Neon's pooled endpoint runs PgBouncer in transaction mode, which doesn't
// support prepared statements; Neon may also take a moment to wake up.
export function createDb(databaseUrl: string) {
  const client = postgres(databaseUrl, { prepare: false, connect_timeout: 10 });
  return drizzle(client, { schema });
}
