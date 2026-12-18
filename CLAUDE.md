# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# palabreo

Cooperative real-time anagram game for Twitch and Kick chat, entirely in Spanish. The streamer opens the game page and shows it on stream with an OBS window capture; viewers play by typing words in chat. **`docs/SPEC.md` is the source of truth** for rules, architecture, data, design and deployment: read the relevant section before implementing anything, and quote it (§N) in reviews and discussions. If the code and the spec disagree, or the spec contradicts itself, stop and ask; don't silently pick one. When the user settles an ambiguity, update `docs/SPEC.md` itself (in Spanish) so it stays the single source of truth.

## Commands

- `pnpm dev` — server (tsx watch, :3000) + web (Vite, :5173). Vite proxies `/api`, `/auth`, `/ws`, `/webhooks` and `/health` to the server; open http://localhost:5173.
- Local setup is hybrid: **only Postgres runs in Docker** (`docker-compose.yml`); server and web run on the host. Don't dockerize the Node apps (production is native Node on Render + Neon, no Docker). Postgres 16 is on host port **5433** (5432 is taken by a system Postgres on this machine; `DB_PORT` overrides it), user/password/db `palabreo`. The init script `docker/postgres/init-test-db.sql` also creates `palabreo_test` for integration tests (`TEST_DATABASE_URL`) and `palabreo_e2e` for the Playwright smoke test (`E2E_DATABASE_URL`); it only runs when the volume is created.
- `pnpm db:up` (waits until healthy) · `db:down` · `db:reset` (drops the volume) · `db:logs` · `db:psql`.
- `pnpm --filter server db:generate` — Drizzle Kit generates SQL migrations into `apps/server/drizzle/` (committed). `pnpm --filter server db:migrate` — applies them with the programmatic migrator (`src/db/migrate.ts`: single session, 10 s timeout, one retry, no-op when there are no migrations).
- `pnpm lint` (ESLint, type-aware) · `pnpm format` / `pnpm format:check` (Prettier) · `pnpm typecheck` (`tsc --noEmit` in every package).
- `pnpm test` — Vitest, one project per package (`vitest.config.ts`). One file: `pnpm test apps/server/tests/health.test.ts`; one project: `pnpm test --project server`; by name: `pnpm test -t "pattern"`.
- Server database tests run against `TEST_DATABASE_URL` (`palabreo_test`, read from the environment or the repo's `.env`): a Vitest global setup (`apps/server/tests/setup/test-database.ts`) applies the migrations once per run, `describeWithDb` (`tests/helpers/db.ts`) truncates every table of the `public` schema before each test, server test files run one at a time, and each database test file holds a Postgres advisory lock so concurrent Vitest processes (the stop hook, the editor extension) wait for each other instead of truncating each other's data. Without the variable they are skipped locally and fail in CI. The setup refuses a database whose name doesn't end in `_test`.
- `pnpm test:e2e` — Playwright smoke test of the game page (`e2e/`, §10): starts its own server (:3100) and Vite (:5180) on `E2E_DATABASE_URL` (`palabreo_e2e`, from the environment or `.env`), which `apps/server/scripts/e2e-seed.ts` migrates, empties and seeds with `e2e/fixtures/board.json` right before the server starts (it refuses a database whose name doesn't end in `_e2e`). Needs `pnpm exec playwright install chromium` once (in `e2e/`); `E2E_BROWSER_CHANNEL=chrome` runs it on the system Chrome instead.
- `pnpm build` — web (`apps/web/dist`) + server bundle (`apps/server/dist/index.js`, esbuild). `pnpm start` runs it; with `NODE_ENV=production` Fastify also serves the web build with SPA fallback.
- `pnpm --filter web build:landing` — landing-only static build (`apps/web/dist-landing`, entry `landing.html`).
- `pnpm dictionary:load-words` / `pnpm dictionary:build-boards` — offline dictionary pipeline, run locally against `DATABASE_URL_UNPOOLED` (never on deploy). `load-words` takes `--min-frequency=N` (default 20) and `--dry-run`, `build-boards` takes `--dry-run` and `--allow-shrink`; run `build-boards` again after every `load-words`; `pnpm dictionary:download` only fetches the pinned sources (SHA-256 verified, cached in `packages/dictionary/data/`). Steps and credits: `packages/dictionary/README.md`.

CI (`.github/workflows/ci.yml`) runs four parallel jobs (quality: lint + format + typecheck; tests, with a Postgres 16 service for the database tests; the Playwright E2E smoke test, with its own Postgres service; build of app and landing) on pull requests and on pushes to `main`/`develop`. When a step adds a new kind of check (Postgres service for DB integration tests, Playwright smoke test), add it to CI in that same step.

A project `Stop` hook (`.claude/hooks/verify.sh`) runs lint + format:check + typecheck + tests at the end of each turn when `apps/`, `packages/` or the tooling config changed, and feeds failures back (up to 3 attempts). Don't run those checks manually before finishing.

## Workflow

- Git flow: `main` deploys (Render auto-deploys from it once CI passes); `develop` is the integration branch; each step of the plan is a feature branch off `develop`, merged by PR. **The user makes the commits and PRs**; only commit when they explicitly ask for that case, and never add a Co-Authored-By/Claude trailer.
- The step-by-step plan and each step's status live in `docs/PLAN.md`: read it to know what's done and what's next, and update the step's status when it's finished.
- Work in plan steps: functional code first, tests as the last sub-step, then close with a suggested commit message: one English summary line, no body.
- Chat with the user in Spanish; code, comments, commits, skills, agents and repo docs (README files, CLAUDE.md) in English. `docs/SPEC.md` stays in Spanish as written. Product copy (UI) is rioplatense Spanish and lives in `apps/web/src/copy.ts`.
- Before finishing a change to the engine, `shared`, the WebSocket protocol, auth/OAuth, webhooks, the DB schema or the game page, delegate a review to the `palabreo-reviewer` subagent.
- Before implementing or changing a Twitch or Kick integration, use the `platform-docs` subagent to check the current official docs (dev.twitch.tv, docs.kick.com): scopes, endpoints and event payloads change (§3).

## Layout

pnpm workspaces (pnpm 10, pinned in `packageManager`; Node ≥ 22.22, `.nvmrc` = 22):

- `packages/shared` (`@palabreo/shared`) — types, Zod schemas for events/commands, `normalize()`, scoring, regions. The single source of truth used by server, web and dictionary.
- `packages/dictionary` (`@palabreo/dictionary`) — offline pipeline (§6.3–6.4). Not deployed. Downloads go to `packages/dictionary/data/` (gitignored).
- `apps/server` — Fastify 5: `src/app.ts` (`buildApp(env)`, used by tests with `app.inject`), `src/index.ts` (listen + graceful shutdown), `src/config/env.ts` (Zod-validated env), `routes/`, `db/` (Drizzle schema + `createDb`), `engine/`, `realtime/`, `adapters/`, `auth/`.
- `apps/web` — React 19 + Vite + React Router 8: `src/router.tsx` (`/` and `/dashboard`, the game page: one view, no sub-routes, §7.13), `src/design/` (`tokens.css`, `global.css`, base components), `src/features/` (`game`: board, HUD, toasts, end screens, sounds; `dashboard`: page blocks, session, settings), `src/realtime/socket.ts` (`GameSocket`), `src/api.ts` (same-origin JSON client), `src/copy.ts`.

## Technical decisions and gotchas

- **Workspace packages are consumed as TypeScript source** (`exports` points at `src/index.ts`): Vite and tsx compile them, and `apps/server/build.mjs` bundles them into the server output while keeping npm deps external. So **any npm dependency that `shared` imports at runtime must also be listed in `apps/server/package.json`** (e.g. `zod`), or the production bundle fails to resolve it.
- Imports are extensionless (`moduleResolution: Bundler`); don't add `.js` suffixes.
- Dependabot (`.github/dependabot.yml`) opens weekly grouped PRs into `develop` (npm minor/patch grouped by dependency type, majors alone, GitHub Actions grouped; 7-day cooldown). Majors of `typescript`, `pnpm` and `@types/node` are ignored on purpose; lift the ignore when you upgrade deliberately.
- TypeScript is pinned to `~6.0` because typescript-eslint doesn't support TS 7 yet. pnpm is pinned to 10 (pnpm 12 is a rewrite; revisit deliberately, not as a drive-by upgrade). Only `esbuild` may run install scripts (`onlyBuiltDependencies` in `pnpm-workspace.yaml`); approve others there explicitly.
- `docs/` is excluded from Prettier: it holds hand-written specs, don't reformat them.
- Two database URLs: `DATABASE_URL` (Neon's **pooled** endpoint in production) for the running app, and `DATABASE_URL_UNPOOLED` (direct endpoint) for migrations and the dictionary pipeline, which need a real session (locks, long transactions) that PgBouncer's transaction mode doesn't give. Locally both point to the Docker database. Code reads them only from the environment; `drizzle.config.ts` loads the repo's `.env` itself when it exists, because Drizzle Kit doesn't.
- The DB client uses `postgres` (postgres.js) with `prepare: false` (pooled endpoint) and a 10 s connect timeout (Neon wakes from suspension, §12).
- Deploy on Render Free: **pre-deploy commands are paid-only**, so `db:migrate` runs at the end of the build command (`pnpm install --frozen-lockfile && pnpm build && pnpm --filter server db:migrate`). `NODE_ENV` is not set on Render (it would make pnpm skip devDependencies during the build); `pnpm start` sets `NODE_ENV=production` at runtime. Migrations apply before the new code is live, so destructive schema changes need expand/contract across two deploys.
- `GET /health` must never touch the database, so Render's health check doesn't keep Neon awake. More generally, DB queries happen only at login, settings, and round start/end; **never per chat message** (§12).
- The game engine (`apps/server/src/engine/`) is pure functions (`applyGuess(state, msg, now) → { state, events }`, `tick`…): no I/O, timers or logging inside the rules. ESLint enforces it with `no-restricted-imports` on that folder. The server timer is the source of truth; clients only render `endsAt`/`serverNow`.
- All external input (webhooks, Twitch events, dashboard commands, settings, env) is parsed with Zod before use. Event and command schemas live in `shared` and are shared with the web client.
- Security headers (`apps/server/src/http/security-headers.ts`, `@fastify/helmet`): same-origin CSP, so no inline scripts/styles in HTML, no external fonts, and any new image host (e.g. platform avatar CDNs) must be added to `img-src`; nothing may be framed (`frame-ancestors 'none'`, `frame-src 'none'`, `X-Frame-Options: DENY`).
- IP rate limiting (`apps/server/src/http/rate-limit.ts`) is opt-in per route: `registerRateLimit` returns one `onRequest` hook per group (`auth`, `upgrade`), passed to the route plugins, and every `/auth/*` route and `/ws/*` upgrade must carry its group's hook (one hook is one shared counter; the plugin's per-route `config.rateLimit` would give each route its own, even with `groupId`); `/health` and `/webhooks/*` never. The client IP trusts exactly `TRUST_PROXY_HOPS` proxies (0 locally); `trustProxy: true` would let a client spoof its IP through `X-Forwarded-For`, which Render appends to.
- Kick webhooks (`routes/webhooks-kick.ts`): the signature check runs first over the raw body (a content parser scoped to that plugin), and dedup only after it. Kick signs every app's events with the same key, so a valid signature only proves the event comes from Kick: `KickChatAdapter`'s map of connected broadcasters is the access gate.
- Never log OAuth tokens, cookies or secrets: the Fastify logger redacts `authorization`, `cookie`, `*.access_token` and `*.refresh_token`; keep sensitive fields out of log objects anyway.
- Styling is CSS Modules + the custom properties in `apps/web/src/design/tokens.css` (§7). No Tailwind, no hardcoded hex colors or font stacks outside `tokens.css`.
- The game page (`/dashboard`, §7.13) is captured whole by OBS, so **everything on it is on stream**: never render tokens, cookies, private URLs or anything that grants access. The game area is a CSS size container; its big sizes (`--game-*` tokens) use `cqi`/`cqb` units with caps, and the answer slots are their own container, so the board fits any window without scrolling (§7.6). Check changes captured at 1920×1080 and 1280×720.
- Game sounds (§7.8) are synthesized with Web Audio in `features/game/sounds.ts` (no audio files, no licenses to track), played from live server messages only, never from snapshots.
- In production one process serves API, WebSocket, webhooks and the web build (the game page) (same origin, no CORS). The landing is a separate static build (§12). Unknown `/api/`, `/auth/`, `/ws/`, `/webhooks/` paths return JSON 404, never the SPA.
