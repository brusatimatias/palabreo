// The pipeline writes only over the direct endpoint: COPY, temp tables and long transactions
// don't work through Neon's pooler (PgBouncer in transaction mode, §12).

/** `DATABASE_URL_UNPOOLED`, or an error that says what to fix; `action` completes "Set … to". */
export function unpooledDatabaseUrl(action: string): string {
  const databaseUrl = process.env.DATABASE_URL_UNPOOLED;
  if (!databaseUrl) throw new Error(`Set DATABASE_URL_UNPOOLED to ${action}.`);
  if (new URL(databaseUrl).hostname.includes('-pooler')) {
    throw new Error("DATABASE_URL_UNPOOLED points to Neon's pooler: use the direct endpoint.");
  }
  return databaseUrl;
}
