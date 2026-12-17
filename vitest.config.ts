import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'shared',
          root: './packages/shared',
          include: ['tests/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'dictionary',
          root: './packages/dictionary',
          include: ['tests/**/*.test.ts'],
          environment: 'node',
          passWithNoTests: true,
        },
      },
      {
        test: {
          name: 'server',
          root: './apps/server',
          include: ['tests/**/*.test.ts'],
          environment: 'node',
          // Migrates the integration-test database (TEST_DATABASE_URL) before the run.
          globalSetup: ['./tests/setup/test-database.ts'],
          // Database tests share one database and empty it before each test: one file at a time.
          fileParallelism: false,
        },
      },
      {
        test: {
          name: 'web',
          root: './apps/web',
          include: ['tests/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          css: { modules: { classNameStrategy: 'non-scoped' } },
        },
      },
    ],
  },
});
