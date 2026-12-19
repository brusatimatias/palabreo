---
name: new-game-event
description: End-to-end recipe for adding or changing a game rule, a server→client event or a game page→server command in palabreo — Zod schema in packages/shared, pure engine function and its emitted events, GameEngine wiring and timers, WebSocket hub broadcast, game page state handling, snapshot, and tests. Use this whenever the user wants the game to do something new or behave differently (a new rule, setting, event, command, round phase or on-screen reaction), or touches apps/server/src/engine, apps/server/src/realtime or the protocol schemas, even if they only describe the gameplay.
effort: low
---

# Adding a rule, event or command to palabreo

Game behavior crosses several layers by hand. Go through them in this order and skip what doesn't apply. The architecture is §5 of `docs/SPEC.md`; the event and command lists are §5.4–5.5. If the change isn't in the spec, confirm the behavior with the user before coding it.

## 1. Protocol (`packages/shared`)

- Add/modify the Zod schema of the event (server → client) or command (game page or room page → server). Events are a discriminated union on `type` with dotted names (`word.found`, `lock.added`…); keep payloads minimal and serializable (epoch ms for times, never `Date`).
- Export the inferred types; server and web both import them. Never hand-write a duplicate type on either side.
- If the event changes what a fresh client must see, extend the `state.snapshot` schema too: a client that connects mid-round must be able to render everything from the snapshot alone. Rooms have their own snapshot (`roomSnapshotEventSchema`: the same without `soundEnabled`, plus `players`) and message unions (`roomServerMessageSchema`, `roomClientMessageSchema`): an incremental event added to the shared list reaches both, a snapshot field must go in both builders (`buildSnapshot`, `buildRoomSnapshot`).

## 2. Rules (pure engine, `apps/server/src/engine`)

- Implement the rule as a pure function: `(state, input, now) → { state, events }`. `now` is passed in; any randomness (board choice, shuffles) takes an injected RNG. No I/O, timers, logging or DB here (ESLint blocks those imports).
- Return the events to emit instead of emitting them. State is treated as immutable.
- New configurable values: add them to the settings shape (`settings` table §6.1, its Zod schema with min/max/default from the spec, the settings control, which the game page and a room's host share) and read them from the state's config, not from globals.
- Decide what happens with the rule while paused, at round end, and when the setting changes mid-round (region and duration can't change during a round).

## 3. Engine runtime (`GameEngine`)

- `GameEngine` holds `Map<channelId, GameState>`, calls the pure functions, schedules the next timer deadline (round end, lock releases, level-end countdown) and forwards events to the hub. Re-arm timers from the state returned by the rules; the server timer is the source of truth.
- Persistence only at the moments §12 allows (round start/end, level snapshot); never per chat message or room guess. A room is one more channel: the engine never needs to know whether a channel is a stream or a room.

## 4. Realtime hub (`apps/server/src/realtime`)

- Broadcast to every socket of the channel: the game page's `/ws/dashboard` (up to 5 tabs) or a room's `/ws/room/:code` (one per player). Everything sent there may end up on stream (§7.13): no secrets in events.
- Commands: accept only from the authenticated owner's sockets or, in a room, the host's (§5.5); parse with the shared schema, ignore/answer an error for invalid ones.

## 5. Clients (`apps/web`)

- Handle the event in the client state reducer (parsed with the shared schema at the socket boundary), then the UI/animation in the matching feature folder. The room page feeds the same reducers (`features/room/state.ts`), so a game event usually needs nothing room-specific; check both pages. Follow the `ui-conventions` skill.
- Times shown to the user derive from `endsAt`/`releasesAt` and the server clock offset.
- New copy goes into `src/copy.ts`.

## 6. Tests (last)

- Engine: unit tests on the pure functions with explicit `now` values — the happy path plus every edge case §2/§10 names (repeats, locked player, lock release by time and by 2 other distinct players, goal rounding up, all words found early, pause/resume recalculating `endsAt`).
- Protocol: schema round-trip for new payloads.
- Integration when the flow crosses layers: dev adapter → engine → hub → test client receives the expected events (§10), and the room socket when the change touches rooms.

Then delegate a review to `palabreo-reviewer`.
