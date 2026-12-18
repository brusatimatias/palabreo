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
| 15 | Deploy and acceptance | `deploy` | ⬜ |
| 16 | Architecture documentation | `architecture-docs` | ✅ |

Order rationale: rules and data first, because everything depends on them. The engine is tested with fixture boards, so it doesn't wait for the real dictionary. With the dev adapter (step 6) the game is playable end to end without platforms, so Twitch and Kick come once the game works. Step 12 was added on 2026-12-17, after the overlay and dashboard (steps 8–9) were built: the OBS overlay is replaced by a single game page the streamer captures from the browser (SPEC §7.13).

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
