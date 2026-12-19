# Palabreo — implementation plan

Step-by-step plan to build the MVP described in [`SPEC.md`](SPEC.md). Each step is a feature branch off `develop`, merged by PR. Within a step: functional code first, tests last, then a `palabreo-reviewer` pass where it applies. Ambiguities in the spec were settled with the user and written into `SPEC.md` itself (2026-12-16).

Status: ⬜ pending · 🟨 in progress · ✅ done

| # | Step | Branch | Status |
|---|---|---|---|
| 0 | Monorepo base and Claude Code tooling | — (on `main`) | ✅ |
| 1 | Shared core | `shared-core` | ✅ |
| 2 | Data model | `data-model` | ✅ |
| 3 | Dictionary: words | `dictionary-words` | ✅ |
| 4 | Dictionary: boards | `dictionary-boards` | ✅ |
| 5 | Game engine | `game-engine` | ✅ |
| 6 | Realtime and dev adapter | `realtime` | ✅ |
| 7 | Design system | `design-system` | ✅ |
| 8 | Overlay | `overlay` | ✅ |
| 9 | Dashboard | `dashboard` | ✅ |
| 10 | Twitch | `twitch` | ✅ |
| 11 | Kick | `kick` | ✅ |
| 12 | Game page (replaces the overlay) | `game-page` | ✅ |
| 13 | Lifecycle and restarts | `lifecycle` | ✅ |
| 14 | Landing | `landing` | ✅ |
| 15 | Deploy and acceptance | `deploy` | ✅ |
| 16 | Architecture documentation | `architecture-docs` | ✅ |
| 17 | Rooms: core and REST | `rooms-core` | ✅ |
| 18 | Rooms: realtime | `rooms-realtime` | ✅ |
| 19 | Room page | `room-page` | ✅ |
| 20 | Both ways to play: landing, legal and docs | `mixed-landing` | ✅ |

Order rationale: rules and data first, because everything depends on them. The engine is tested with fixture boards, so it doesn't wait for the real dictionary. With the dev adapter (step 6) the game is playable end to end without platforms, so Twitch and Kick come once the game works. Step 12 was added on 2026-12-17, after the overlay and dashboard (steps 8–9) were built: the OBS overlay is replaced by a single game page the streamer captures from the browser (SPEC §7.13).

Steps 17–20 were added on 2026-12-19 for the online rooms mode (SPEC §13): play with friends through an invite link or a room code, with the stream and friends modes presented with equal weight everywhere (§1, §7.10). A room is one more channel for the engine (a `streamers` row with `platform = 'room'` and a no-op `room` adapter), so the engine, rules, dictionary, OAuth, webhooks and the streamer's game page stay untouched. Server first (REST, then realtime, so each step is testable on its own), then the room page, then the landing and docs, once the product they describe exists. They don't depend on step 15: deploy can happen before, between or after them.

---

## 1. Shared core — `packages/shared`
Spec: §2, §5.1, §5.4, §5.5, §6.2, §6.5.
- `normalize()` exactly as §6.5.
- Letter scores table and word scoring (×2 for full-seed words).
- Regions: bit per country (`regions.ts`), selectable profiles (`general`, `todo`, `rioplatense`, `espana`, `mexico`, each country) with labels and help text, and `matchesProfile(regions, profile)` (`general` requires all bits).
- `ChatMessage` type/schema and `Platform`.
- Settings schema with defaults and ranges (round 60–300 s, goal 30–100 %, lock 0–60 s, region, layout, sound).
- Zod schemas for every server→client event (§5.4), including `state.snapshot`, and every dashboard→server command (§5.5), plus `ping`/`pong`.
- Tests: the mandatory normalization cases, scoring, bitmask/profiles, schema round trips.

## 2. Data model — `apps/server/src/db`
Spec: §6.1, §12.
- Drizzle schema: `streamers`, `settings`, `words`, `boards`, `game_sessions` (with the extra `snapshot` jsonb column), `played_boards`; indexes and unique constraints.
- First migration, applied locally.
- Minimal repositories for what the next steps need (settings get/update, boards picking with the 30-day exclusion, game session insert/update).
- AES-256-GCM helpers for tokens (`TOKEN_ENCRYPTION_KEY`), so the schema's encrypted columns have their format fixed from the start.
- Tests: repositories against `palabreo_test` (migrated by a Vitest global setup; Postgres service in CI), encryption round trip and tamper detection.

## 3. Dictionary: words — `packages/dictionary`
Spec: §6.2, §6.3.
- Pinned RLA-ES version; download of every country's `.dic`/`.aff` into `data/`.
- Expansion with `hunspell-reader`; merge into one entry per normalized word with the region bitmask; `display` = most frequent visible form.
- Filters: proper nouns, acronyms, characters outside `[a-zñáéíóúü]`, length 3–9. No blacklist.
- Frequencies from FrequencyWords (Spanish), configurable threshold.
- Regional whitelists `whitelist.<code>.txt` (bypass the threshold).
- `pnpm dictionary:load-words`: bulk load into `words` over `DATABASE_URL_UNPOOLED`, reporting counts and table size.
- Credits for FrequencyWords (CC-BY-SA 4.0) in `NOTICE` and the package README.
- Tests: mini fixture dictionary with 3 regions (merge, bitmasks, whitelists, `display` choice).

## 4. Dictionary: boards
Spec: §6.4, §2 "Tablero".
- Sub-anagram computation by letter multiset (in `shared`, reused at runtime).
- `pnpm dictionary:build-boards`: seeds from the `general` profile, 6–9 letters, 15–40 answers for `general`; answers stored with their bitmask; target ≥ 300 boards per length; size report.
- Runtime helper: filter a board's answers by profile and check the 15–40 range.
- Tests: sub-anagrams with repeated letters and ñ, region filtering, board eligibility.

## 5. Game engine — `apps/server/src/engine`
Spec: §2, §5.2.
- Pure rules: start round (board choice with injected RNG, shuffled letters, sorted slots, goal rounded up), guess handling (first token, `!`, length bounds, normalization, repeats, locks), lock release by time and by 2 other distinct players, goal reached, round end (time or all found), stars, level progression and difficulty by level, game over, restart, pause/resume, shuffle, skip level, per-game ranking.
- Rule helpers shared by the engine and the board builder, in `shared`: goal count and the 80 % star threshold (both rounded up), seed length by level, 8 s level end, 15–40 answers.
- Board choice: walk `findBoardCandidates` until one fits the profile (15–40 answers); if the whole page fails, ask for more instead of giving up. Use `playableAnswers` from `shared`, parse `answers` with `boardAnswerSchema` once when a board is loaded, and keep the stored order (already slot order, `compareAnswers`) instead of re-sorting. Narrow profiles can run short of 9-letter boards (453 for `general`): plan a fallback. Continue a saved game before calling `createGameSession`, which closes open games.
- `GameEngine` runtime: `Map<channelId, GameState>`, timers armed from state deadlines, level-end countdown (8 s), event forwarding, stats and per-level snapshot persistence at the allowed moments.
- Tests: every rule listed in §10 with explicit `now` values, using fixture boards.

## 6. Realtime and dev adapter — `apps/server/src/realtime`, `adapters/dev`, `auth`
Spec: §5.1, §5.3, §5.5, §8, §12.
- Sessions with the encrypted cookie; CSRF protection on mutating routes. A dev-only login (`NODE_ENV=development`) that creates/uses a fake `dev` streamer, so the dashboard works before OAuth exists.
- `/ws/overlay?token=` (read-only) and `/ws/dashboard` (session); `state.snapshot` on connect, then incremental events; `endsAt` + `serverNow`; `ping`/`pong`.
- Commands from the dashboard: owner-only, Zod-validated, routed to the engine.
- Dev adapter fed by a simulator endpoint/command.
- Rate limits: 5 msg/s per chat user, plus a per-channel cap.
- REST: `/api/me`, `/api/settings` (GET/PATCH, region and duration locked mid-round), `/api/regions`, `/api/overlay-token/rotate`.
- Engine wiring (notes from step 5): build `GameEngine` with `createEngineStore(db)`, `emit` → hub and `onError` → logger, and call `updateSettings` after `PATCH /api/settings`. `game.stop` has no event: push a fresh `state.snapshot` after `game.start`, `game.restart` and `game.stop` resolve. A `noBoards` `game.over` can arrive without a `round.ended` before it. Build `state.snapshot` from `GameState` (locks with `releasesAt`/`remainingMs`; `resumable` from `findResumableGame` when no game is running).
- Tests: integration dev adapter → engine → hub → test WebSocket client; command authorization; settings validation.

## 7. Design system — `apps/web/src/design`
Spec: §7.1–7.5, §7.11.
- Fonts loading, `Tile` (L/M/S with point values), `Button` variants and states, `AnswerSlot` states, badges, lock chip, panel, logo (full, icon, monochrome).
- A dev-only preview page to see every component.
- Tests: rendering of the component states.

## 8. Overlay — `apps/web/src/routes/Overlay.tsx`, `src/features`
Spec: §5.3, §7.5–7.7.
- WebSocket client with exponential backoff (1 s → 30 s), Zod parsing, client state reducer, server-clock offset.
- 1920×1080 canvas scaling; `full` and `compact` layouts; slots in 2–4 columns, never scrolling.
- HUD, letters, slots, lock bar (max 6 + "+N"), toast queue (max 3), level-end and game-over screens, paused veil, waiting and offline states.
- Every animation in §7.7 with its reduced-motion fade.
- Tests: reducer unit tests; Playwright smoke test (§10) driving a round through the dev adapter; added to CI.

## 9. Dashboard — `apps/web/src/routes/Dashboard.tsx`
Spec: §7.9.
- Layout with sidebar (Partida, Configuración, Overlay, Cuenta).
- Partida: chat connection status, big controls, live overlay preview (scaled iframe), game ranking; "Conectando…" until the snapshot arrives.
- Configuración: sliders, region selector (profiles first, then countries, with help lines), layout and sound; autosave with "Guardado ✓"; locked controls mid-round.
- Overlay: hidden URL with show/copy, OBS step-by-step instructions (dashboard first, then OBS), regenerate with confirmation.
- Chat simulator (development only).
- Security headers (deferred from step 6): register `@fastify/helmet` once the server serves the dashboard and overlay build. CSP limited to same origin (scripts, styles, fonts, `connect-src` including `wss:` of the same host), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` (keeps the overlay token out of referrers). `frame-ancestors`: the dashboard embeds the overlay in an iframe (§7.9), so allow `'self'` for `/overlay/*` and `'none'` for the rest; OBS browser sources load the URL directly, so they are unaffected. Test the headers with `app.inject` and check the live preview still renders.
- Tests: settings form behavior, command buttons per game state.

## 10. Twitch — `adapters/twitch`, `auth`
Spec: §3, §5.1, §8. Check the current docs with `platform-docs` first.
- OAuth login and callback, streamer upsert, encrypted tokens, automatic refresh, "reconnect your account" on failure (add an auth-error value to `connection.status`). Make `TOKEN_ENCRYPTION_KEY` required.
- EventSub WebSocket: welcome, keepalive, reconnect, `session_reconnect`, revocation; `channel.chat.message` subscription per channel.
- Notes from step 6: the OAuth callback is a GET, so the Origin check doesn't cover it: verify the `state` parameter. Sessions are stateless (§8), so logout doesn't revoke a stolen cookie; if that matters, add a `sessionVersion` on `streamers` checked by `requireSession` and the dashboard upgrade (which could also check the streamer still exists).
- IP rate limiting (deferred from step 6): add `@fastify/rate-limit` on `/auth/*` (login, callback, logout) and on the `/ws/*` upgrade attempts, keyed by client IP (`trustProxy` behind Render's proxy). Per-channel limits (chat 5/30 per second, socket caps) already exist; this covers anonymous floods before a session or token is known. Keep `/health` and `/webhooks/*` out of it.
- Note from step 9: the CSP's `img-src` is `'self' data:` (`apps/server/src/http/security-headers.ts`); add Twitch's avatar CDN (`profile_image_url` host) so the dashboard's Cuenta section can show it.
- Tests: payload fixtures from the docs, session handling with a fake WebSocket server, token refresh.

## 11. Kick — `adapters/kick`, `auth`
Spec: §3, §5.1, §8, §12. Check the current docs with `platform-docs` first.
- OAuth 2.1 + PKCE login and callback.
- `POST /webhooks/kick`: signature verification over the raw body, rejection of invalid requests, dedup by message id.
- Subscribe/unsubscribe to `chat.message.sent` via API.
- Local testing through a tunnel (cloudflared/ngrok).
- Notes from step 6: `/webhooks/` is exempt from the Origin check, so the signature check must be the very first thing the webhook route does.
- Note from step 9: add Kick's avatar CDN to `AVATAR_HOSTS` in `apps/server/src/http/security-headers.ts` (the CSP's `img-src`).
- Tests: signature fixtures (valid, tampered, wrong key, missing header), payload parsing.
- Done in code and tests (2026-12-17). Before merging, a manual smoke test against the real Kick through a tunnel: login, avatar shown (confirms `https://files.kick.com` in `AVATAR_HOSTS`), the dashboard creates the chat subscription, chat messages play. Confirm what the docs leave open: the public-key format and whether it needs auth, that the subscription list holds only this app's, what a duplicate subscribe does, and the `invalid_grant` body of a rejected refresh.
- Closed as done (2026-12-18) without the manual smoke test, at the user's call: the open points above stay unconfirmed until the first real Kick login.
- Smoke test through an ngrok tunnel (2026-12-18): login with Kick works and real chat messages reach the game (so the chat subscription is created and webhook signatures verify). The adapter doesn't log the subscription at `info`, so it wasn't seen in the logs. In production (2026-12-18) an account without a profile picture got a default avatar from `https://kick.com/img/default-profile-pictures/`, which the CSP blocked; that path is now in `AVATAR_HOSTS` (an uploaded picture on files.kick.com is still unseen). Still unconfirmed: the idle unsubscribe, what a duplicate subscribe does and the `invalid_grant` body.
- Left to step 13: on-demand unsubscribe when idle, orphan subscription cleanup on boot, and reporting a subscription Kick drops later (it unsubscribes apps whose webhook keeps failing for a day).

## 12. Game page (replaces the overlay) — `apps/web/src/features`, `apps/server`
Spec: §7.13 (decided 2026-12-17), then every section it lists.
- One page at `/dashboard`, no sidebar or sub-routes: the game (HUD, letters, slots, locks, toasts, pause, level-end and game-over screens) in the main area, controls and chat status, settings, results (hits and the game ranking, no failed attempts), a compact account block and a short "Cómo mostrarlo en el stream" help (OBS window capture, don't minimize the window). The dev chat simulator stays, development only.
- Fluid layout for a normal desktop browser window, readable when captured at 1920×1080 and 1280×720; the game area never scrolls. Reuse the overlay's components and animations; drop the fixed 1920×1080 canvas.
- Everything on the page is visible on stream: it must never show tokens, cookies or private URLs.
- Sound plays in the page itself, off with `sound_enabled`.
- Remove what no longer serves: `/overlay/:token`, `/ws/overlay`, `POST /api/overlay-token/rotate`, close codes `4001`/`4004`, the `overlay_layout` setting, the Overlay section, the iframe preview and the `frame-ancestors` exception (`'none'` everywhere). Drop `streamers.overlay_token` and `settings.overlay_layout` with a Drizzle migration, so the dev database keeps its data. Update `shared` schemas (snapshot, settings) to match.
- Update `docs/SPEC.md` (sections listed in §7.13) and `PLAN.md`; README/CLAUDE.md changes, if any, go in this step too.
- `palabreo-reviewer` pass (protocol, schema, web).
- Tests: page layout and states, settings without the layout option, server routes and protocol without the overlay; the Playwright smoke test moves to the game page with the dev login.
- Progress (2026-12-17), by sub-step:
  1. Server and `shared`: overlay socket, token route, close codes, layout setting and frame exception removed; `soundEnabled` is top-level in `state.snapshot`; migration `0003_drop_overlay`; the hub caps 5 sockets per channel.
  2. Web: `/dashboard` is one view (header with the compact account, `GameStage`, side column with controls, ranking, settings, stream help and the dev simulator); `features/overlay` became `features/game`; fluid sizes from container units (`--game-*` tokens, §7.6). Checked in Chromium captured at 1920×1080 and 1280×720.
  3. Sound (§7.8): synthesized with Web Audio (no audio files or licenses), from live server messages only, plus a tick per second in the last 10 s. This covers the sound item that was in step 14.
  4. SPEC (§1, §3–§8, §10–§12), PLAN, README, CLAUDE.md, the reviewer agent and the `ui-conventions` / `new-game-event` skills updated.
  5. Tests: game area states, slots sizing variables, toast dismissal, sounds (`soundsFor`, countdown, `SoundPlayer` with a fake `AudioContext`, the hooks), no iframe on the page; the E2E smoke test moved to `e2e/game-page.spec.ts` (plays a round from the page's own controls, checks the game area never scrolls, also at 1280×720). `palabreo-reviewer` pass: no blocking findings; the countdown moved out of the shell (fewer re-renders), the sound flag follows a snapshot at once, and the countdown carrying on after a reconnection is written into §7.8.

## 13. Lifecycle and restarts
Spec: §12.
- On-demand subscription manager: subscribe when the game page opens or a game starts; unsubscribe after 5 min with no game and no game page connected; orphan Kick subscriptions cleaned on boot.
- "Continuar desde el nivel X" / "Empezar de nuevo" from the saved snapshot.
- SIGTERM: `connection.status: restarting`, save pending snapshots, close in < 10 s.
- Notes from step 6: today `ChatService.connect` runs when a dashboard opens and nothing disconnects; build the idle teardown on `hub.clientCount` + the engine state, call `ChatService.disconnect`, and drop the channel's entry from the hub's `connections` map. Offer a retry after an `error` status (today only a new dashboard connection retries).
- Tests: subscription manager timing, restore from snapshot.
- Progress (2026-12-18), by sub-step:
  1. `realtime/channel-lifecycle.ts`: the one place that connects a channel's chat (game page opening, game starting) and tears it down after 5 min with no game and no page (chat unsubscribed, idle game released from the engine, hub status forgotten); a page opening during a teardown waits for it. A chat `error` is retried on its own (5 s, 15 s, 30 s, then every 60 s) while the channel is active, never an `authError` (decided instead of a retry button, §12).
  2. Kick: app access token (`client_credentials`, memory only); boot sweep of orphan chat subscriptions (connects wait for it; only the production server runs it, `sweepKickSubscriptions`: it deletes every subscription of the Kick app); every 10 min while channels are connected, a dropped subscription forgets the channel and reports `error`, so the lifecycle subscribes again. Unconfirmed until the first real run: that the unfiltered list with the app token holds every subscription of the app, and that the app token can delete the ones made with a user token.
  3. SIGTERM: the lifecycle stops, the pages get `restarting` and are closed, the engine stops its timers and chat and waits for queued commands and writes in flight; the process exits after 9 s at most. Kick subscriptions aren't deleted on shutdown (the next boot sweeps them).
  4. "Continuar desde el nivel X" already worked from step 9; the game area now shows "Reiniciando el servidor…" instead of the lost round (no countdown) between `restarting` and the new server's snapshot (§7.6).
  5. Tests: lifecycle timing and retries, hub (emptied channel, forget, restart notice), engine (`release`, shutdown waiting for writes), Kick (app token, unfiltered list, sweep, subscription checks), restart end to end (graceful shutdown, continue from the saved level with its ranking), the game area while restarting. SPEC §5.1, §7.6 and §12 updated.

## 14. Landing
Spec: §7.10.
- Hero with floating tiles and login CTAs (with the "despertando el servidor" notice), "Cómo se juega" with real mini components, region section, streamer steps, footer with RLA-ES and FrequencyWords credits.
- Mobile first; `build:landing` output checked.
- Sound effects moved to step 12 (synthesized on the game page, §7.8).
- Progress (2026-12-18), by sub-step:
  1. Hero: logo, title, subtitle, both login buttons (plain links to the app's login) with the "despertando el servidor" notice, and cream tiles floating over the navy background (static with reduced motion). The landing build bakes in the app origin (`VITE_APP_URL`) and fails without it or with a non-https one.
  2. "Cómo se juega" with real game pieces (tiles, answer slots, lock chips, level badge and stars), "Tu español, tus palabras" and "Para streamers" (two steps and the logins again).
  3. Footer (legal links, contact email, not-affiliated note, RLA-ES and FrequencyWords credits with their licenses) and short privacy and terms pages, written from what the app stores (the user's call: their email as contact, brief pages). The landing build now has `landing/` as its root and emits `index.html`, `privacidad/index.html` and `terminos/index.html` (it used to emit only `landing.html`, which a static host wouldn't serve at `/`); the app routes the same two paths.
  4. Checked at 320, 360, 768, 1024, 1920 and a landscape phone on the static build: the hero logo was too wide under 390 px (`Logo` now takes a CSS length), and the footer links got 44 px touch targets. Keyboard order, focus ring and reduced motion checked.
  5. Tests: login URLs, the waking notice (and its reset on back-forward cache), sections, footer links and credits, legal pages, routes, the fluid logo and the build's `VITE_APP_URL` check. SPEC §7.10 and §12, README and PLAN updated.

## 15. Deploy and acceptance
Spec: §11, §12.
- Neon project (Postgres 16), Render Web Service and Static Site, environment variables, OAuth apps' production redirect URLs, Kick webhook URL.
- `TRUST_PROXY_HOPS` on Render: count the `X-Forwarded-For` entries its proxies append (log one real request) and set it. Left at 0, every client shares the proxy's IP and one rate-limit budget; set too high, clients can spoof their IP (§8).
- Load the dictionary and boards into Neon.
- Sentry (free plan, no sensitive data).
- CI: smoke test included; Render auto-deploys from `main`.
- Walk through the 9 acceptance criteria of §11.
- Notes from step 14: the Static Site needs `VITE_APP_URL` (the app origin; the build fails without it), the `X-Content-Type-Options: nosniff` and `X-Frame-Options: DENY` headers, and, if Render doesn't resolve them alone, redirects from `/privacidad` and `/terminos` to their trailing-slash versions (§12). Use the production URLs in the Twitch and Kick apps' privacy policy field (`/privacidad/`).

## 16. Architecture documentation
Spec: §5, §6.1, §12. Added on 2026-12-18, in the style of the user's other projects (hand-written SVG diagrams plus README sections).
- Progress (2026-12-18), by sub-step:
  1. `docs/architecture.svg`: viewers, Twitch and Kick, the streamer's game page and OBS, the Fastify process with its modules (chat adapters, `/auth/*`, `/webhooks/kick`, WebSocket hub, `GameEngine`, `channel-lifecycle`), Render, the static landing, the offline dictionary pipeline and Neon.
  2. `docs/class-diagram.svg`: the per-streamer tables and the dictionary tables, with relations, constraints and notes; keep it in sync with `apps/server/src/db/schema.ts`.
  3. README: `Architecture`, `Data model` and `Design decisions` (zero cost, restarts, Kick webhooks, security, dictionary and regions).

## 17. Rooms: core and REST — `packages/shared`, `apps/server/src/db`, `apps/server/src/rooms`, `routes/`
Spec: §13.1–§13.4, §13.7, §5.6, §6.1, §8.
- `shared`: `'room'` in `PLATFORMS`; room code generation alphabet, normalization and validation (Crockford Base32, 8 chars, case-insensitive, dashes/spaces, O → 0, I/L → 1, a pasted link) and its display format (`K7Q2-M9XD`); the player name schema (2–16 chars, allowed characters, collapsed spaces) and the comparison key for uniqueness (no case, no accents); REST request/response schemas.
- Migration: the `room` value of the `platform` enum and the `rooms` table (`streamer_id` PK with cascade, unique `code`, `created_at`, `last_active_at`). Postgres can't use a new enum value in the transaction that adds it: keep the enum change in its own migration if the migrator wraps them in one transaction. Expand-only, safe for a single deploy.
- Room cookie: one encrypted cookie per room (`SESSION_SECRET`, `httpOnly`, `secure`, `sameSite=lax`, 24 h, renewed on load) with the room's streamer id, player id, name and host flag.
- In-memory room registry (`rooms/`): players `{ id, name, isHost, online }` per room, 20-player cap, unique names, kicked ids; a player coming back with a valid cookie is re-added (also after a restart), keeping the cookie's name.
- Routes: `POST /api/rooms` (one transaction: `streamers` row, `rooms` row, default `settings`; host cookie; code collisions retried; deletes up to 100 expired rooms), `GET /api/rooms/:code` (room + who the cookie says the player is, settings for the host), `POST /api/rooms/:code/players` (`404`, `409 ROOM_FULL`, `409 NAME_TAKEN`, `400`; updates `last_active_at`), `PATCH /api/rooms/:code/settings` (host only, same rules as `/api/settings`, region and duration locked during a round). `Origin` check on every state-changing route; new IP rate-limit groups for creating (10/h) and joining (30/min) rooms.
- Expiry: 24 h after `last_active_at` (also updated at game start and level end through the engine store); an expired room answers `404` and is deleted when opened; never delete a room with a game or pages in memory.
- `palabreo-reviewer` pass (shared, schema, routes).
- Tests: code and name helpers (unit), migration on the test database, every route and error case, the cookie (tampered, other room, expired), expiry and the cascade delete, rate limits.
- Progress (2026-12-19), by sub-step:
  1. `shared` (`room.ts`): code alphabet, `generateRoomCode` (from an injected random source, so the web can reuse the module), `parseRoomCode` (case, dashes, spaces, O/I/L, pasted link), `formatRoomCode`, `playerNameSchema` and `playerNameKey`, the REST schemas and the `ROOM_FULL` / `NAME_TAKEN` errors (uppercase like the rest of the API; SPEC §13.3 updated). `'room'` joins `PLATFORMS`; `/api/me` narrows to `streamerPlatformSchema`, since a room never logs in. Migration `0004_rooms` (the `room` enum value and the `rooms` table; one migration is enough because nothing uses the new value in that transaction). Repository `db/repositories/rooms.ts`: create (streamer row, room and default settings in one transaction, null on a taken code), find by code, touch, delete, delete expired.
  2. Room cookie (`auth/room-cookie.ts`): one cookie per room (`palabreo_room_<CODE>`), AES-256-GCM with a key derived from `SESSION_SECRET` by HKDF under its own label (a room cookie can't pass for the streamer session or the other way around), the cookie name as associated data (it can't be moved to another room) plus a room id check, an expiry inside the payload, 24 h, `httpOnly`, `sameSite=lax`, `secure` in production. In-memory `RoomRegistry` (`rooms/registry.ts`): join (cap and unique names), restore from a cookie (kept even when full or the name was taken in between; refused once kicked), online flag, kick (never the host), the rooms with a page connected (the expiry sweep skips them), release.
  3. Routes (`routes/rooms.ts`, wired in `app.ts`): `POST /api/rooms` (201 with the code, host joins the registry, host cookie; up to 5 code draws), `GET /api/rooms/:code` (the cookie's player restored and the cookie renewed; a kicked player's cookie is cleared; settings for the host only), `POST /api/rooms/:code/players` (201; already in → the same answer without joining again; `ROOM_FULL` / `NAME_TAKEN`; touches the room), `PATCH /api/rooms/:code/settings` (401 without a player, 403 `NOT_ROOM_HOST`, `roomSettingsPatchSchema` without the sound, the same game lock as `/api/settings`, now shared as `settingsLockedByGame`). A malformed, unknown or expired code is `404 ROOM_NOT_FOUND`; a bad name `400 INVALID_NAME`. Rate-limit groups `roomCreate` (10/h) and `roomJoin` (30/min); the global `Origin` check covers the POST and PATCH routes.
  4. Expiry (`rooms/expiry.ts`): the engine store touches the room when a game starts (`createGameSession`) and when a level ends (`saveLevelSnapshot`, through the session's streamer); for a streamer's channel the update matches nothing. Opening an expired room deletes it (cascade) and forgets it in the registry and the engine; `POST /api/rooms` sweeps up to 100 expired rooms, oldest first, and a failed sweep only logs. A room in use (a page connected or a game running) is never deleted: opened past its expiry, it's touched and counts as active, so a long lobby doesn't turn into a 404. The registry now tells `roomIds()` and `isConnected()` instead of a connected list.
  5. Tests (done before the review, at the user's call): `shared` room helpers (code generation, parsing, format, names, key, room settings patch); the room cookie (round trip, attributes, encrypted, 24 h expiry, bound to its room by name and id, tampered values and another secret); the registry and the expiry helpers; the repository on the test database (create, taken code, touches, cascade delete without touching streamers or boards, sweep order, limit and `keep`); the engine store touching a room; the routes end to end (create, lookups however the code is typed, joins, `NAME_TAKEN`, `ROOM_FULL` at the 21st, already-in, foreign and tampered cookies, back after a restart from the cookie alone, cookie renewal, host-only settings, 404 on every route of an expired room, the sweep, both rate limits).
  6. `palabreo-reviewer` pass: no blocking findings. Applied: the OAuth session's platform narrowed to `StreamerPlatform`; comments on the sweep's race window and on `roomsInUse` walking the registry only; a reflowed comment; the missing route tests above. Left on purpose: no IP limit on `GET /api/rooms/:code` (40-bit codes can't be guessed; revisit if abused), and the create limit of 10/h per IP, which a shared NAT could hit (a product call, as specified).

## 18. Rooms: realtime — `adapters/room`, `routes/`, `realtime/`
Spec: §13.3–§13.5, §5.1, §5.3–§5.5, §12.
- `RoomAdapter`: no-op `connect`/`disconnect`; `onMessage` emits players' guesses as `ChatMessage` (`platform: 'room'`, player id, name), with the same per-user and per-channel rate limits as the chat. Registered in production too.
- `wss://…/ws/room/:code`: cookie + `Origin` check, IP rate-limit `upgrade` group; one socket per player (a new one closes the old); snapshot with the player list on connect; counts as an open page for `channel-lifecycle` (teardown after 5 min idle drops the room's players from memory, the room stays in the database).
- Protocol in `shared`: `room.players` (full list on every join, connect, disconnect, kick), `room.closed` (`kicked`, only to that player), client messages `guess` (`{ text }`, up to 30 chars, any player) and `room.kick` (host only); the existing game commands accepted from the host's socket only. No sound flag in the room snapshot. `connection.status` only ever `restarting` in a room.
- Graceful shutdown: room sockets get `restarting` and close like the game page's; "Continuar desde el nivel X" works for rooms from the saved snapshot.
- Notes from step 17: `roomsInUse` (the expiry sweep's keep list) walks the registry only, so a room's game must never run without its players in the registry: don't release a room from the registry while its game runs. Tests left for this step because they need a running game or a connected page: the room `PATCH /settings` locked during a game (409), a kicked player's cookie rejected and cleared through the routes, and an expired room in use surviving both opening and the sweep.
- `palabreo-reviewer` pass (protocol, realtime, adapter).
- Tests: integration room socket → `RoomAdapter` → engine → every player's socket; host-only commands rejected for guests; kick; one socket per player; reconnect with the cookie after a restart (same name, ranking kept); lifecycle teardown of an idle room.
- Progress (2026-12-19), by sub-step:
  1. `RoomAdapter` (`adapters/room/room-adapter.ts`, registered in every environment): `connect`/`disconnect` only mark the room as listening; `guess(roomId, { id, name }, text)` emits a `ChatMessage` with the player id as user id (locks and ranking follow the player, not the name), dropped while the room isn't connected; the chat service's rate limits apply as to any chat. Protocol in `shared` (`protocol.ts`): `roomPlayerStateSchema` (`{ id, name, isHost, online }`), `room.players`, `room.closed` (`kicked`), the room snapshot (the game page's `state.snapshot` without `soundEnabled`, plus `players`; same `type`, its own union), `guess` (1–30 chars) and `room.kick` (`playerId`); `roomServerMessageSchema` and `roomClientMessageSchema` (the game commands, `guess`, `room.kick`, `ping`). The incremental events are one list shared by both unions.
  2. Room socket (`routes/ws-room.ts`, `/ws/room/:code`): `Origin` check, the live room (expired rooms deleted unless in use, through `rooms/lookup.ts`, now shared with the REST routes), the player from the room cookie (restored after a restart; 401 without one or once kicked), the `upgrade` rate-limit group; `pageOpened` for the channel lifecycle. One socket per player: a newer one closes the old with `4000`. Connecting and closing set the player online/offline and broadcast `room.players`. `guess` goes to `RoomAdapter.guess`; `room.kick` (host only) sends `room.closed`, closes with `4001` and broadcasts the list; game commands only from the host (a guest's are dropped), run through `runGameCommand`, now shared with `/ws/dashboard` in `routes/ws-messages.ts` with `onMessages`. The hub knows two kinds of client: room sockets skip the 5-tab cap, get the room snapshot (`buildRoomSnapshot`: no sound, `connection: 'connected'`, `players`) on connect and on resets, and only hear `connection.status` when it's `restarting`; `broadcastRoomPlayers` reads the registry. The lifecycle's new `onTeardown` releases an idle room's players from the registry (never during a game, as step 17 required).
  3. Restarts: no new logic needed. Room sockets live in the hub, so the existing `preClose` hook already sends them `restarting` and closes them; the saved game, `resumable` and `game.start` from `saved` go by channel id, and each player's cookie restores the same player id, so the saved ranking stays theirs. Only the shutdown comment in `app.ts` changed; the behavior is covered by the tests of this step.
  4. Tests: `shared` room messages (the room snapshot without sound and with players, `room.players`, `room.closed`, `guess` limits, `room.kick` by uuid, nothing room-only on the dashboard socket); `RoomAdapter` (message shape, dropped while not connected, the chat service's per-user limit); `buildRoomSnapshot`; the hub's room clients (room snapshot, no tab cap, only `restarting`, `room.players`, each kind its own snapshot on a reset); the lifecycle's `onTeardown` (called at teardown, never while a game runs); and the room socket end to end (`http/room-socket.test.ts`): upgrade auth (origin, unknown room, no cookie, another room's cookie), snapshot and `room.players` on connect and disconnect, a guest's guess on every page with their name, host-only commands and kicks, kick (`room.closed`, `4001`, out of the list, cookie refused and cleared, back with another name), one socket per player (`4000`, still online, the new socket plays), the room settings locked during a game (409), a restart (`restarting`, `1001`) and "Continuar" with the guest's ranking kept by id, the idle teardown forgetting the players (and the kicked list) while the room stays, and an expired room in use surviving both the sweep and opening. `injectWS`'s in-memory socket never completes a close handshake on the server side, so those tests close sockets with `terminate()` and run ws' close timeout on fake timers. The test helper `listen` is generic over the socket's message type.
  5. `palabreo-reviewer` pass: no blocking findings (auth, Origin, kick and replace races, the game page path of the hub, the lifecycle/registry/expiry interplay and the `injectWS` reasoning checked). Applied: a comment on why a new player's snapshot already shows them online, the shutdown comment re-wrapped, the `RoomAdapter` import in order, and the restart test now asserts a room only ever hears `restarting`. Left on purpose: `pageOpened` isn't awaited before the upgrade (a guess right after an idle teardown could be dropped, with no game running); the kicked list goes with the players at the idle teardown, as §13.3 says ("mientras la sala esté en memoria"); player ids are visible to every player and are never a credential (the cookie is).

## 19. Room page — `apps/web/src/features/room`, `src/router.tsx`, `src/copy.ts`
Spec: §13.2, §13.5, §13.6, §7.5, §7.8.
- Routes `/sala/nueva` (create with your name; below it, "¿Te pasaron un código?" with the join-by-code field) and `/sala/:code`.
- Entry screen without a valid cookie: "Te invitaron a jugar a Palabreo", a three-line how-to, name field, inline errors (full room, taken or invalid name), and "Esta sala no existe o ya venció" with "Crear una sala".
- Room view reusing `GameStage` and the §7.5 components: header with the code (`K7Q2-M9XD`), "Copiar link" (system share sheet on phones when available) and a per-device sound toggle (`localStorage`); waiting room (players, big code, link, the host's Iniciar right there); the guess input bar (Enter or "Mandar", clears and keeps focus, no autocorrect/autocapitalize, `enterkeyhint="send"`, disabled with a reason outside a running round); side column with players (host badge, online dot, kick with confirmation for the host), ranking and, for the host only, the game controls and settings (no sound, no chat status); "Te sacaron de la sala" after `room.closed`. Names without `@`.
- Mobile first from 320 px portrait: the input bar stays above the virtual keyboard (`visualViewport`), the game zone takes the remaining height; rooms-only exception: the slots list scrolls inside its panel if the S tile would go under 16 px. 44 px touch targets. Check at 360×740, 390×844, landscape phone, 1280×720 and 1920×1080.
- A shared join-by-code field component, reused by the landing in step 20.
- `palabreo-reviewer` pass (web).
- Tests: create and join flows and their errors, the code field (normalization, pasted link, inline error), host vs guest views, input behavior, kicked state, sound preference; Playwright smoke test `e2e/room.spec.ts` with two browser contexts (host creates, guest joins with the code, host starts, guest's word shows up with their name on both pages), run in the existing E2E CI job.
- Progress (2026-12-19), by sub-step:
  1. Routes `/sala/nueva` (`routes/NewRoom.tsx`: create with your name; below, "¿Te pasaron un código?") and `/sala/:code` (`routes/Room.tsx`: a code typed any other way redirects to its canonical link; loading, entry, not found, failed, inside). `features/room/`: the REST client (`api.ts`), error messages next to the field (`errors.ts`: taken name, full room, invalid name, rate limited), `PlayerNameForm` (checked with `playerNameSchema` before it travels), the shared `RoomCodeField` (uppercase and the dash while typing through `typedRoomCode`, a pasted link left alone, `parseRoomCode` on submit, inline error, `onCode` so the landing can navigate to the app's origin), `RoomScreen` (the centered card, mobile first), `RoomEntry` (the three-line how-to and the name), `RoomNotFound`, and a minimal `RoomView` the next sub-step grows. Copy under `copy.room`. Unlocking audio on "Entrar"/"Crear sala" goes with the sounds, in the next sub-step.
  2. Room view (`features/room/RoomView.tsx`) over `useRoomGame` (the room socket through the generalized `GameSocket`, which now takes its message schema, its outgoing type and close codes that stop it instead of reconnecting: `ROOM_REPLACED_CLOSE` 4000 and `ROOM_KICKED_CLOSE` 4001, now in `shared` and used by the server). `roomReducer` feeds the game page's reducers with the room snapshot turned into the page's (this device's sound in, players out) and keeps the player list. Header (`RoomHeader`: the code, "Copiar link" with "¡Copiado!", the system share sheet on touch devices, the sound toggle kept in `localStorage` by `useSoundPreference`); the waiting room in the game area before a game (`RoomLobby`: players, the big code to dictate, the host's Iniciar and "Continuar desde el nivel X"); `GameStage` as is; the guess field (`GuessBar`: Enter or "Mandar", emptied and focused, no autocorrect or capitals, `enterkeyhint="send"`, 30 chars, disabled with the reason in its placeholder); after a game over the end screen stays and `AgainBar` replaces the field (host: "Otra partida"); side column with `PlayersPanel` (online dot, host badge, "(vos)") and the ranking; `RoomClosed` for a kick ("Te sacaron de la sala") or another tab ("Jugar acá" takes the room back). Names without `@` through a `PlayerNameFormat` context (`design/playerName.ts`) read by the lock chip, the toast and the ranking; `copy.locks.locked` and `copy.toast.lead` now take the shown name. One shared `SoundPlayer` (`sharedSoundPlayer`), unlocked on the "Crear sala"/"Entrar" tap. A socket that keeps failing rereads the room: an expired room or a refused cookie leaves the view.
  3. Host controls: `RoomControls` (the game page's `GameControls` for each phase, without the chat status), first in the side column so a phone host finds them right under the game; the kick in `PlayersPanel` with an inline confirmation ("¿Sacar a Tomi?"); the settings through `SettingsPanel`, now split from `SettingsSection` (which keeps the streamer's page as it was) and fed by a `SettingsSource`: `useSettings` takes one (`streamerSettings` by default, `roomSettings(code)` for a room: read from `GET /api/rooms/:code`, saved with `PATCH /api/rooms/:code/settings`), without the sound. "Otra partida" after a game over sends `game.restart`, like the game page's "Jugar de nuevo".
  4. Phones: below 900 px the header and the game area take exactly the visible height (`useVisibleHeight` keeps `--room-visible-height` at `visualViewport.height`, so the field stays above the virtual keyboard; dvh as fallback), with the side column under them; the field scrolls itself into view when the keyboard opens. The slots' room-only exception through a `SlotsLayoutContext` (`fit` everywhere, `scroll` in rooms): on a game area under 600 px the list flows in rows with 16–22 px tiles and scrolls inside its panel. Every button in the room page is at least 44 px tall. Header on one line under 480 px (the "P" tile instead of the wordmark, no code label) and slimmer in landscape.
  5. Tests: room helpers (`typedRoomCode`, `roomLink`, error messages, `roomReducer`/`pageSnapshot`); `GameSocket` on a room (its schema, the final close codes stop it, any other close reconnects); the room pages end to end in jsdom with a fake socket (`tests/room/room.test.tsx`: name checked before it travels, create and land as host, rate limited, join by code with the dash while typing, look-alikes and a pasted link, canonical redirect, gone room, entry with taken name and full room, host vs guest waiting room and controls, settings without sound, the guess field, names without `@`, kick with confirmation, kicked and replaced screens, sound preference, back to the entry when the cookie stops working); tests and the game page E2E updated for `copy.locks.locked`/`copy.toast.lead` taking the shown name; `resetSharedSoundPlayer` between sound tests. Playwright `e2e/room.spec.ts`: host and guest in two browser contexts (create, join with the code typed in lowercase with the dash, start, the guest's word with their name on both pages, no `@`), and a 360×740 phone (field in the visible height, no sideways scroll). The phone check and screenshots at 390×844, 740×360, 1280×720 and 1920×1080 found and fixed: the page grid's named areas leaking into the phone layout, the main column growing to its content, the HUD (now two rows under 480 px of game area, as is the board's padding), and the landscape phone hiding the answers (slots scroll and no toast reserve under 420 px of game height, a slimmer locks reserve). These container queries only apply in rooms (`data-layout='scroll'` on the game area, from `SlotsLayoutContext`).
  6. `palabreo-reviewer` pass: no blocking findings (security, host gating, copy, tokens checked). Applied: the room is read again every 30 s while its socket stays offline, not only once, so an expired room or a lost cookie always leaves the reconnecting state; the room settings report a missing host cookie (and a 403 on save) as a 401, which reads the room again; the compact HUD, board, toast band and locks rules scoped to rooms, so the streamer's page never changes at any window size; the guess field's focus ring like every other input; one `visualViewport` listener at a time in the guess field; one stable "Sonido" label with `aria-pressed` on the sound toggle. Tests added for "Otra partida" (host and guest) and the repeated recheck; the room tests wait for the socket the view opens in an effect. `pnpm verify` and the Playwright suite (4 tests) pass.

## 20. Both ways to play: landing, legal and docs
Spec: §1, §7.10, §7.12, §12.
- Landing: hero naming both ways with two equal CTA groups ("En tu stream": Twitch and Kick; "Con amigos": "Crear una sala" and the join-by-code field, which validates in the browser and navigates to the app's `/sala/<CÓDIGO>`), the waking notice on every CTA; "Cómo se juega" copy about "los jugadores", not "tu chat"; "Para streamers" replaced by "Cómo arrancar" with two equal columns. Keep the current explanation style and real mini components.
- Privacy and terms: what a room stores (code, host name, game stats and ranking with player names), deleted when the room expires; no account, email or other data.
- Docs with mixed framing: README (intro, architecture, data model, design decisions), `docs/architecture.svg` and `docs/class-diagram.svg` (`room` adapter and socket, `rooms` table), CLAUDE.md, the `palabreo-reviewer` agent and the `ui-conventions` / `new-game-event` / `chat-platform-integration` skills where they assume a stream.
- Check the static landing at 320, 360, 768, 1024 and 1920.
- Tests: landing CTAs and URLs (including the code field navigation and its inline error), sections, legal pages.
- Progress (2026-12-19), by sub-step:
  1. Landing: hero with the title and subtitle naming both ways and `PlayChoices`, two groups of the same size ("En tu stream": `LoginButtons`; "Con amigos": `RoomButtons`, "Crear una sala" to the app's `/sala/nueva` and step 19's `RoomCodeField`, which on a well-formed code goes to the app's `/sala/<CÓDIGO>`), side by side from 720 px; `newRoomUrl`/`roomUrl` next to `loginUrl` in `appUrl.ts`. The waking notice is now `useWaking` + `WakingNotice`, shown by any button of the group. "Cómo se juega" talks about "los jugadores"/"todos". "Para streamers" (`StreamerSteps`) is replaced by "Cómo arrancar" (`GettingStarted`): two columns of the same size, "En tu stream" (2 steps, Twitch and Kick) and "Con amigos" (3 steps, "Crear una sala" and the code field), side by side from 768 px.
  2. Privacy and terms (`copy.legal`, the same pages in the app and the landing build): the intro names both ways; a new "Si jugás en una sala" (no account, email or other data, only a name; what a room stores: its code, the host's name, its games' stats and ranking with player names and points; the words typed aren't stored; everything deleted when the room expires, 24 h after its last use); cookies now list the session cookie and the room cookie (one per room, encrypted, name and host flag, 24 h); deleting data says rooms delete themselves (or write with the code); terms get "Tu sala" (the host picks who to invite and can kick; names aren't reviewed) and outages "durante un stream o una partida en una sala". Updated on 2026-12-19.
  3. Docs with mixed framing: README (intro with both ways; architecture: two pages one game, a room as one more channel, the `room` adapter, both sockets, the landing's room links; data model: per channel, the `rooms` table, players only in memory; a new "Rooms without accounts or timers" design decision; room cookies and rate limits in security; structure). `docs/architecture.svg`: the friends' browsers and the room page with their arrows (`/api/rooms`, `/ws/room`, snapshot and events), the `room` adapter, `/api/rooms`, `/ws/room`, the lifecycle releasing room players, room links from the landing, `rooms` in the database. `docs/class-diagram.svg`: per channel, `platform` with `room`, the `rooms` table and its 0..1 relation, no room players stored. CLAUDE.md (intro, E2E, review triggers, layout, DB moments, Zod inputs, rate-limit groups, lifecycle, the room page and rooms notes, one process), the `palabreo-reviewer` agent (both sockets, host-only commands, room cookies, a Rooms checklist, scoped room layout, copy for both ways) and the skills (`new-game-event`: room snapshot and unions, both pages; `ui-conventions`: a Room page section, names via `usePlayerName`, copy for both ways, per-device sound; `chat-platform-integration`: the `room` adapter isn't a platform).
  4. Checks and tests: the landing (the app's `/`, same components as the static build) at 320, 360, 768, 1024 and 1920 px found the code field's input widening its columns past the screen (an input's own minimum width; now zero base width and growing); no horizontal overflow left, every CTA at least 44 px. The static landing build links its room buttons to `VITE_APP_URL`. Tests: `newRoomUrl`/`roomUrl`, both groups in the hero and every CTA twice with its URL, the waking notice on "Crear una sala", the howTo without "tu chat", "Cómo arrancar" with its two columns, `RoomButtons` checking the code, the inline error and going to the room's URL (a pasted link too, through an injectable `goTo`), and the legal pages' room sections. `palabreo-reviewer` pass: no blocking findings; applied: the join prompt reuses `copy.room.join.title`, and a comment on why joining from the landing is a full navigation. `pnpm verify` passes.
