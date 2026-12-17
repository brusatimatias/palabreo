-- Runs only when the volume is created (first `pnpm db:up` or after `pnpm db:reset`).
-- Separate database for integration tests, so they never touch the dev data.
CREATE DATABASE palabreo_test OWNER palabreo;
