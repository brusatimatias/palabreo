# Palabreo

Cooperative real-time anagram game for Twitch and Kick chat, entirely in Spanish. The streamer opens
the game page, shows it on stream with an OBS window capture, and their audience plays by typing
words in chat.

The full specification lives in [`docs/SPEC.md`](docs/SPEC.md) (in Spanish).

## Requirements

- Node.js 22 LTS (`.nvmrc`)
- pnpm 10 (`npm i -g pnpm@10` or `corepack enable`)
- Docker with Compose (only for Postgres)

## Local development

The setup is hybrid: **Postgres runs in Docker and the Node apps run directly on your machine**
(instant reload, direct debugging, and no pnpm-workspace issues inside containers). Production
doesn't use Docker: Render runs native Node and the database is Neon.

```sh
pnpm install
cp .env.example .env    # fill in the values
pnpm db:up              # Postgres 16 in Docker (waits until it's ready)
pnpm --filter server db:migrate
pnpm dev                # server on :3000 + web on :5173
```

Open http://localhost:5173. Vite proxies `/api`, `/auth`, `/ws`, `/webhooks` and `/health` to the
server.

### Kick locally

Kick delivers chat through webhooks, so it needs a public HTTPS URL even in development. Put the
whole app behind one tunnel to Vite (it proxies the server routes) and point everything at it:

1. Start a tunnel to Vite: `ngrok http 5173` (better with a static domain,
   `ngrok http --url=<your-static-domain> 5173`, so the URL doesn't change), or `cloudflared tunnel`.
2. Set `PUBLIC_BASE_URL=https://<tunnel>` in `.env` and restart `pnpm dev`. The server builds the
   OAuth callbacks and checks `Origin` against it, and Vite allows that host
   (`server.allowedHosts`), so nothing else needs configuring.
3. Create a Kick app at https://kick.com/settings/developer with the redirect URL
   `https://<tunnel>/auth/kick/callback`, put its id and secret in `.env`, and turn on
   "Enable Webhooks" with `https://<tunnel>/webhooks/kick`. Use a development app: the webhook URL
   is one per app.
4. Open the app at `https://<tunnel>`, not at localhost.

With a non-localhost `PUBLIC_BASE_URL` the development login and the chat simulator are off. Set it
back to `http://localhost:5173` when you're done. Without the tunnel the login works, but no chat
message arrives.

### Local database

- Postgres 16 listens on **`localhost:5433`** (not 5432, so it doesn't clash with a Postgres
  installed on the system). Change it with `DB_PORT` in `.env`, together with the port in the
  database URLs.
- User, password and database: `palabreo` / `palabreo` / `palabreo`.
- When the volume is created, a separate **`palabreo_test`** database is created too, for
  integration tests (`docker/postgres/init-test-db.sql`).
- Data persists in the `palabreo-db` volume across restarts.

| Command         | What it does                                                |
| --------------- | ----------------------------------------------------------- |
| `pnpm db:up`    | starts Postgres and waits until it's healthy                |
| `pnpm db:down`  | stops it (data is kept)                                     |
| `pnpm db:reset` | deletes the volume and recreates it empty (reruns the init) |
| `pnpm db:logs`  | follows the container logs                                  |
| `pnpm db:psql`  | opens `psql` inside the container                           |

### Database URLs

The app never knows where the database is: it only reads environment variables. Locally they come
from `.env`; in production they're set in Render's dashboard.

| Variable                | Local           | Production (Neon)                             |
| ----------------------- | --------------- | --------------------------------------------- |
| `DATABASE_URL`          | Docker Postgres | **pooled** endpoint (host contains `-pooler`) |
| `DATABASE_URL_UNPOOLED` | same as above   | **direct** endpoint                           |

The running app uses the pooled URL. Migrations and the dictionary pipeline use the direct one,
because they need a real session that Neon's pooler (PgBouncer in transaction mode) doesn't
provide. Create the Neon project with **Postgres 16** to match local development.

### Migrations

- `pnpm --filter server db:generate` creates a SQL migration in `apps/server/drizzle/` from the
  Drizzle schema (`apps/server/src/db/schema.ts`). Commit the generated files.
- `pnpm --filter server db:migrate` applies pending migrations, using `DATABASE_URL_UNPOOLED`
  (falling back to `DATABASE_URL`).

## Scripts

| Command                        | What it does                                     |
| ------------------------------ | ------------------------------------------------ |
| `pnpm dev`                     | server and web with live reload                  |
| `pnpm lint`                    | ESLint                                           |
| `pnpm format`                  | Prettier                                         |
| `pnpm typecheck`               | TypeScript in every package                      |
| `pnpm test`                    | Vitest                                           |
| `pnpm build`                   | web and server builds                            |
| `pnpm start`                   | runs the production build                        |
| `pnpm dictionary:load-words`   | loads the dictionary into the database (offline) |
| `pnpm dictionary:build-boards` | generates the boards (offline)                   |

## Deployment (Render + Neon)

Branches: `main` deploys, `develop` integrates feature branches through PRs.

**App** (Render Web Service, Free):

- Build command: `pnpm install --frozen-lockfile && pnpm build && pnpm --filter server db:migrate`
  (Render's pre-deploy command is only available on paid instances, so migrations run at the end of
  the build; if the build fails, nothing is migrated).
- Start command: `pnpm start` (sets `NODE_ENV=production`).
- Health check path: `/health`.
- Environment: every variable in `.env.example` except `NODE_ENV`, `DB_PORT` and
  `TEST_DATABASE_URL`. **Don't set `NODE_ENV` on Render**: during the build it would make pnpm skip
  the devDependencies the build needs.

**Landing** (Render Static Site): build command
`pnpm install --frozen-lockfile && pnpm --filter web build:landing`, publish directory
`apps/web/dist-landing`, and the environment variable `VITE_APP_URL` set to the app's origin
(e.g. `https://palabreo-app.onrender.com`): the login buttons link there, and the build fails
without it. The output has `index.html`, `privacidad/index.html` and `terminos/index.html`.

The dictionary data (`dictionary:load-words`, `dictionary:build-boards`) is loaded from a local
machine against Neon with `DATABASE_URL_UNPOOLED`; it doesn't run on deploy.

## Structure

```
apps/server         Fastify: REST API, WebSocket, webhooks and the game engine
apps/web            React: landing and the game page
packages/shared     types, Zod schemas, normalization, scoring and regions
packages/dictionary offline dictionary and board pipeline
```

## Credits

The dictionary is built from [RLA-ES](https://github.com/sbosio/rla-es) (LGPL-3.0+ / GPL-3.0+ /
MPL-1.1). See [`NOTICE`](NOTICE).
