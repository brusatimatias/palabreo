// Playwright smoke test of the game page (docs/SPEC.md §10): a real server on the E2E database
// and the Vite dev build, so the dev login and the chat simulator are available.
import { randomBytes } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';
import { e2eDatabaseUrl, SERVER_PORT, SERVER_URL, WEB_PORT, WEB_URL } from './env';

const databaseUrl = e2eDatabaseUrl();

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  // One channel (the dev streamer) and one game: tests share it, so they run one at a time.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
    // E2E_BROWSER_CHANNEL=chrome runs on the system Chrome instead of Playwright's build.
    ...devices['Desktop Chrome'],
    channel: process.env.E2E_BROWSER_CHANNEL || undefined,
    viewport: { width: 1920, height: 1080 },
  },
  webServer: [
    {
      // The seed runs first in the same command, so the server never boots on a stale database.
      command: 'pnpm --filter server e2e:seed && pnpm --filter server exec tsx src/index.ts',
      url: `${SERVER_URL}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: 'development',
        LOG_LEVEL: 'warn',
        PORT: String(SERVER_PORT),
        PUBLIC_BASE_URL: WEB_URL,
        E2E_DATABASE_URL: databaseUrl,
        DATABASE_URL: databaseUrl,
        DATABASE_URL_UNPOOLED: databaseUrl,
        SESSION_SECRET: randomBytes(32).toString('base64url'),
        TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      },
    },
    {
      command: `pnpm --filter web exec vite --port ${WEB_PORT} --strictPort`,
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { PALABREO_SERVER_URL: SERVER_URL },
    },
  ],
});
