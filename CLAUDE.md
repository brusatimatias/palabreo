# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# palabreo

Cooperative real-time anagram game for Twitch and Kick chat, entirely in Spanish. The streamer adds an OBS overlay; viewers play by typing words in chat. **`docs/SPEC.md` is the source of truth** for rules, architecture, data, design and deployment: read the relevant section before implementing anything, and quote it (§N) in reviews and discussions. If the code and the spec disagree, or the spec contradicts itself, stop and ask; don't silently pick one.

## Commands

- `pnpm dev` — server (tsx watch, :3000) + web (Vite, :5173). Vite proxies `/api`, `/auth`, `/ws`, `/webhooks` and `/health` to the server; open http://localhost:5173.
- `pnpm db:up` — local Postgres 16 (docker compose). `pnpm --filter server db:generate` / `db:migrate` — Drizzle Kit migrations (`apps/server/drizzle/`).
- `pnpm lint` (ESLint, type-aware) · `pnpm format` / `pnpm format:check` (Prettier) · `pnpm typecheck` (`tsc --noEmit` in every package).
- `pnpm test` — Vitest, one project per package (`vitest.config.ts`). One file: `pnpm test apps/server/tests/health.test.ts`; one project: `pnpm test --project server`; by name: `pnpm test -t "pattern"`.
- `pnpm build` — web (`apps/web/dist`) + server bundle (`apps/server/dist/index.js`, esbuild). `pnpm start` runs it; with `NODE_ENV=production` Fastify also serves the web build with SPA fallback.
- `pnpm --filter web build:landing` — landing-only static build (`apps/web/dist-landing`, entry `landing.html`).
- `pnpm dictionary:load-words` / `pnpm dictionary:build-boards` — offline dictionary pipeline, run locally against `DATABASE_URL` (never on deploy).

A project `Stop` hook (`.claude/hooks/verify.sh`) runs lint + format:check + typecheck + tests at the end of each turn when `apps/`, `packages/` or the tooling config changed, and feeds failures back (up to 3 attempts). Don't run those checks manually before finishing.

## Workflow

- Git flow: `main` deploys (Render auto-deploys from it once CI passes); `develop` is the integration branch; each step of the plan is a feature branch off `develop`, merged by PR. **The user makes the commits and PRs**; only commit when they explicitly ask for that case, and never add a Co-Authored-By/Claude trailer.
- Work in plan steps: functional code first, tests as the last sub-step, then close with a suggested commit message: one English summary line, no body.
- Chat with the user in Spanish; code, comments, commits, skills and agents in English. Product copy (UI) is rioplatense Spanish and lives in `apps/web/src/copy.ts`.
- Before finishing a change to the engine, `shared`, the WebSocket protocol, auth/OAuth, webhooks, the DB schema or the overlay, delegate a review to the `palabreo-reviewer` subagent.
- Before implementing or changing a Twitch or Kick integration, use the `platform-docs` subagent to check the current official docs (dev.twitch.tv, docs.kick.com): scopes, endpoints and event payloads change (§3).

## Layout

pnpm workspaces (pnpm 10, pinned in `packageManager`; Node ≥ 22.22, `.nvmrc` = 22):

- `packages/shared` (`@palabreo/shared`) — types, Zod schemas for events/commands, `normalize()`, scoring, regions. The single source of truth used by server, web and dictionary.
- `packages/dictionary` (`@palabreo/dictionary`) — offline pipeline (§6.3–6.4). Not deployed. Downloads go to `packages/dictionary/data/` (gitignored).
- `apps/server` — Fastify 5: `src/app.ts` (`buildApp(env)`, used by tests with `app.inject`), `src/index.ts` (listen + graceful shutdown), `src/config/env.ts` (Zod-validated env), `routes/`, `db/` (Drizzle schema + `createDb`), `engine/`, `realtime/`, `adapters/`, `auth/`.
- `apps/web` — React 19 + Vite + React Router 8: `src/router.tsx` (`/`, `/dashboard`, `/overlay/:token`), `src/design/` (`tokens.css`, `global.css`, base components), `src/features/`, `src/copy.ts`.

## Technical decisions and gotchas

- **Workspace packages are consumed as TypeScript source** (`exports` points at `src/index.ts`): Vite and tsx compile them, and `apps/server/build.mjs` bundles them into the server output while keeping npm deps external. So **any npm dependency that `shared` imports at runtime must also be listed in `apps/server/package.json`** (e.g. `zod`), or the production bundle fails to resolve it.
- Imports are extensionless (`moduleResolution: Bundler`); don't add `.js` suffixes.
- TypeScript is pinned to `~6.0` because typescript-eslint doesn't support TS 7 yet. pnpm is pinned to 10 (pnpm 12 is a rewrite; revisit deliberately, not as a drive-by upgrade). Only `esbuild` may run install scripts (`onlyBuiltDependencies` in `pnpm-workspace.yaml`); approve others there explicitly.
- `docs/` is excluded from Prettier: it holds hand-written specs, don't reformat them.
- The DB client uses `postgres` (postgres.js) with `prepare: false` (Neon's pooled endpoint is PgBouncer in transaction mode) and a 10 s connect timeout (Neon wakes from suspension, §12).
- `GET /health` must never touch the database, so Render's health check doesn't keep Neon awake. More generally, DB queries happen only at login, settings, and round start/end; **never per chat message** (§12).
- The game engine (`apps/server/src/engine/`) is pure functions (`applyGuess(state, msg, now) → { state, events }`, `tick`…): no I/O, timers or logging inside the rules. ESLint enforces it with `no-restricted-imports` on that folder. The server timer is the source of truth; clients only render `endsAt`/`serverNow`.
- All external input (webhooks, Twitch events, dashboard commands, settings, env) is parsed with Zod before use. Event and command schemas live in `shared` and are shared with the web client.
- Never log OAuth tokens, cookies or secrets: the Fastify logger redacts `authorization`, `cookie`, `*.access_token` and `*.refresh_token`; keep sensitive fields out of log objects anyway.
- Styling is CSS Modules + the custom properties in `apps/web/src/design/tokens.css` (§7). No Tailwind, no hardcoded hex colors or font stacks outside `tokens.css`.
- In production one process serves API, WebSocket, webhooks and the dashboard/overlay build (same origin, no CORS). The landing is a separate static build (§12). Unknown `/api/`, `/auth/`, `/ws/`, `/webhooks/` paths return JSON 404, never the SPA.
