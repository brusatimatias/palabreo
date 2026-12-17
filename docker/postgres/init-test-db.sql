-- Runs only when the volume is created (first `pnpm db:up` or after `pnpm db:reset`).
-- Separate databases for the integration tests (Vitest) and the E2E smoke test (Playwright),
-- so they never touch the dev data or each other.
CREATE DATABASE palabreo_test OWNER palabreo;
CREATE DATABASE palabreo_e2e OWNER palabreo;
