import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';

// Drizzle Kit doesn't read .env by itself. Locally we load the repo's .env;
// in production there's no file and the variables come from the environment.
const envFile = new URL('../../.env', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    // Schema work goes through Neon's direct endpoint, not the pooler.
    url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? '',
  },
});
