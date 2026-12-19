# Palabreo

Cooperative real-time anagram game in Spanish, played two ways with the same rules:

- **On a stream**: a Twitch or Kick streamer opens the game page, shows it on stream with an OBS
  window capture, and their audience plays by typing words in chat.
- **With friends**: anyone creates a room, shares its link or its 8-character code, and everyone
  enters with a name and plays from their own phone or computer. No accounts.

The full specification lives in [`docs/SPEC.md`](docs/SPEC.md) (in Spanish).

## Architecture

![Palabreo's architecture: viewers type in Twitch or Kick chat; Twitch delivers the messages over an EventSub WebSocket and Kick over signed webhooks, and room players send their words over the room's WebSocket, to one Fastify process on Render, whose chat adapters (Twitch, Kick, room) feed the in-memory game engine, which broadcasts events over WebSockets to the streamer's game page, captured by OBS, and to every room page; the process uses Neon PostgreSQL only at login, on settings changes, when rooms are created or joined, and at game start, level end and game end; the landing is a separate static site and the dictionary is built offline into the same database](docs/architecture.svg)

Palabreo is one Node process: Fastify serves the REST API, the game page's and the rooms' WebSockets, Kick's webhooks and the React build from the same origin, so there's no CORS and no cookie ever leaves the app's domain.

- **Two pages, one game.** The streamer opens `/dashboard` and captures that browser window with OBS: there's no separate overlay, so nothing on it may grant access (no tokens, cookies or private URLs). Room players open `/sala/<CODE>`, the same game area plus a field to send words, made for phones first.
- **A room is one more channel.** It has a row in `streamers` with `platform = 'room'`, so settings, game sessions, played boards, the engine, the hub and the channel lifecycle work for it unchanged. Its players' words come in through a `room` chat adapter, as `ChatMessage`s, with the same rate limits as a chat.
- **Chat in, events out.** Each source of guesses has an adapter that turns it into a normalized `ChatMessage`: Twitch through one EventSub WebSocket per channel (Twitch doesn't mix different users' subscriptions in one session), Kick through webhooks, rooms through the room socket, and a chat simulator in development. The engine applies each guess and emits events, which the hub broadcasts to the channel's open pages.
- **The engine is pure and lives in memory.** The rules are pure functions (`applyGuess(state, message, now) → { state, events }`, `tick`, ...) with no I/O; `GameEngine` wraps them with one `GameState` per channel, one timer per game, and the database behind an injected interface. ESLint forbids I/O imports in `apps/server/src/engine/`.
- **The server's clock is the only clock.** The timer travels as `endsAt` with `serverNow`; the page animates it locally, corrected for clock skew, and never decides when a round ends.
- **Chat is listened to only while someone plays.** `channel-lifecycle` is the one place that connects a channel's chat: when its game or room page opens or a game starts. After 5 minutes with no game and no page it unsubscribes and drops the idle game (and an idle room's players). A failed chat link is retried (5, 15 and 30 s, then every minute) while the channel is active.
- **Shared code is the contract.** `packages/shared` holds the Zod schemas of every event and command, `normalize()`, scoring and the regions, used by the server, the web app and the dictionary pipeline alike.
- **Two deployables.** The app runs on a Render free web service; the landing is a separate static site whose buttons (Twitch and Kick logins, "Crear una sala", the join-by-code field) link to the app. The dictionary pipeline never runs on deploy: it's run locally against the database.

## Data model

![Data model: the per-channel tables (streamers, with streamers and rooms alike, settings, game_sessions with its level snapshot, played_boards, and rooms for a room's code and last activity) and the dictionary tables built offline (words, boards with its answers as JSON), with their relations and constraints](docs/class-diagram.svg)

- **Per channel (a streamer or a room):** `streamers` (one row per platform account; OAuth tokens encrypted with AES-256-GCM), `settings` (created with the defaults on first read; range checks in the database), `game_sessions` (totals plus a snapshot saved at each level end) and `played_boards` (when each board was last played, so boards don't repeat for 30 days). Deleting a streamer cascades to all of them.
- **Rooms:** a room is a `streamers` row with `platform = 'room'` (no tokens) plus a `rooms` row with its unique code and `last_active_at`. Players aren't stored: they live in memory, and each one's identity travels in their room cookie. Their names only reach the database inside a game's ranking snapshot, and go with the room when it expires.
- **Dictionary:** `words` and `boards` are built offline and only read by the app. A board copies its answers, with their display form and regions, into a JSON column, so picking a round's board needs no join with `words`. Rebuilding keeps each board's id while its seed stays valid, so the play history survives it.
- **No table per message.** Guesses, locks, the round in progress and a room's players live only in memory. The database is touched at login, on settings changes, when a room is created or joined, and at game start, level end and game end; never per chat message or guess.
- **Streamer ids are random UUIDs**, because the id travels in the session cookie and identifies the channel everywhere.

## Design decisions

### Zero cost: sleep when nobody plays

Everything runs on free plans that sleep when idle: Render stops the app after 15 minutes without incoming traffic and Neon suspends after 5 minutes without queries. So nothing keeps them awake on purpose (no cron, no external pings), and only real use does: an open game page pings every 60 s, and chat subscriptions exist only while a channel is active. `GET /health` never touches the database, so Render's health check doesn't wake Neon. The app uses Neon's pooled endpoint; migrations and the dictionary pipeline use the direct one, since they need a real session.

### Restarts

Render can restart the free service at any time, and the games live in memory. At each level end the game's level, region, settings and ranking are saved to `game_sessions`, so after a restart the game page offers to continue from that level (the interrupted round is lost). On `SIGTERM` one ordered shutdown hook stops scheduling chat teardowns and retries, tells the pages the server is restarting, closes their sockets, stops the engine's timers and waits for pending writes before closing the database.

### Rooms without accounts or timers

A room needs no account: the host and each guest pick a name, and the server hands them an encrypted cookie for that room (AES-256-GCM with a key derived from `SESSION_SECRET` under its own label, the cookie name as associated data, 24 h) with the room, their player id, their name and whether they're the host. That cookie alone identifies them, so after a restart players come back with their name and their ranking. Codes are 8 Crockford Base32 characters (40 random bits), typed in any case, with or without the dash, and O/I/L read as 0/1. A room expires 24 h after its last activity, without timers or cron: an expired room is deleted when someone opens it, and up to 100 are swept each time a room is created; a room with a page connected or a game running is never deleted. The host's commands and kicks are the only ones applied; one socket per player.

### Kick webhooks

Kick signs every app's events with the same key, so a valid signature only proves an event comes from Kick. The webhook verifies the RSA signature over the raw body first (with a body parser scoped to that route), then dedupes by message id, and only then lets through events of broadcasters this server has connected. Kick also drops an app's subscriptions without notice when its webhook fails for a day, so they're checked every 10 minutes while channels are connected; and at boot, in production only, the subscriptions left by a previous run are deleted.

### Security

The session cookie is encrypted and holds only the streamer id, so no request needs a sessions table; a room cookie can't pass for it, nor the other way around. OAuth logins carry a `state` and a PKCE verifier (required by Kick). Both WebSocket upgrades check their cookie and the origin. Every `/auth/*` route and `/ws/*` upgrade shares an IP rate limit, creating and joining rooms have their own (10 per hour and 30 per minute), with the client IP trusted through exactly `TRUST_PROXY_HOPS` proxies. The CSP is same-origin only and nothing may be framed. All external input (webhooks, platform events, commands, settings, environment) is parsed with Zod before use, and the logger redacts tokens and cookies.

### Dictionary and regions

Words come from the RLA-ES Hunspell dictionaries, one per country, expanded to every inflected form, merged into one row per normalized word with a bitmask of the countries where it exists, and filtered by frequency in FrequencyWords so the game uses words people know. A streamer picks a profile (`general`, every word in all countries; `rioplatense`; a single country; ...) and a round's answers are filtered by it. Boards are chosen from `general` seeds of 6 to 9 letters with 15 to 40 answers, so one board works in every region. Sources are pinned by SHA-256, so the build is reproducible.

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
apps/server         Fastify: REST API, WebSockets, webhooks, rooms and the game engine
apps/web            React: landing, the game page and the room page
packages/shared     types, Zod schemas, normalization, scoring and regions
packages/dictionary offline dictionary and board pipeline
```

## Credits

The dictionary is built from [RLA-ES](https://github.com/sbosio/rla-es) (LGPL-3.0+ / GPL-3.0+ /
MPL-1.1). See [`NOTICE`](NOTICE).
