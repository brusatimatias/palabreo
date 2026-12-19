---
name: chat-platform-integration
description: How to build or change palabreo's Twitch and Kick integrations — OAuth login (Twitch OAuth, Kick OAuth 2.1 + PKCE), encrypted token storage and refresh, the ChatAdapter interface, Twitch EventSub WebSocket, Kick webhooks with signature verification and dedup, on-demand subscriptions and the dev chat simulator. Use this whenever working in apps/server/src/adapters or apps/server/src/auth, on /auth/* or /webhooks/* routes, or debugging chat messages that don't reach the game.
effort: low
---

# Twitch and Kick integrations

Spec: `docs/SPEC.md` §3 (stack), §5.1 (adapters), §5.6 (routes), §6.1 (`streamers`), §8 (security), §12 (on-demand lifecycle, local webhooks).

## 0. Check the current docs first

Platform APIs change. Before writing or changing integration code, run the `platform-docs` subagent with the concrete question (scopes, endpoint, payload, signature details, limits). Code against what it reports, and leave a comment with the doc URL next to non-obvious protocol details (header names, signed string format). If the docs contradict the spec, tell the user before choosing.

## 1. Adapter contract

- Every platform implements `ChatAdapter` (§5.1) and only produces normalized `ChatMessage` objects (`channelId` is **our** streamer id, `userId`/`username` are the platform's, `receivedAt` epoch ms). No game logic, normalization of words or scoring in adapters: the engine does that with `normalize()` from `shared`.
- Parse every incoming platform payload with a Zod schema (lenient about extra fields, strict about the ones we use). Drop and log (without content secrets) what doesn't parse.
- Rate limits sit between adapters and the engine: >5 msg/s from one user are ignored, plus a per-channel cap (§8).

## 2. Twitch

- OAuth authorization code flow; request only the scopes the docs say `channel.chat.message` needs.
- One EventSub **WebSocket** connection per server instance; one `channel.chat.message` subscription per connected channel, created with that streamer's user token and the connection's `session_id`.
- Handle `session_welcome`, `session_keepalive` (reconnect if the keepalive window passes with no message), `session_reconnect` (connect to the new URL before closing the old one; subscriptions carry over) and `revocation`. Check the subscription-per-connection limits in the docs.

## 3. Kick

- OAuth 2.1 with PKCE: store the `code_verifier` and `state` server-side (or in the encrypted session) between `/auth/kick` and the callback.
- `POST /webhooks/kick`: verify the signature with Kick's public key over the **raw body** before parsing JSON (register a raw-body content parser for this route only). Reject invalid ones with 401 and don't process them.
- Deduplicate by message/event id (in-memory TTL set is enough with one instance); Kick may retry deliveries. Respond 2xx fast and process after.
- Subscribe to `chat.message.sent` through the API when the channel becomes active; unsubscribe when it goes idle; on boot, delete orphan subscriptions left by a previous run (§12).
- Local development needs a public HTTPS tunnel (cloudflared/ngrok) and a dev Kick app whose webhook URL points to it.

## 4. Tokens and sessions

- Access and refresh tokens are encrypted with AES-256-GCM (`TOKEN_ENCRYPTION_KEY`, random 12-byte IV per value, auth tag stored with it, a version prefix like `v1:` so the format can evolve). Decrypt only where a call needs it.
- Refresh before expiry; on refresh failure mark the account as needing reconnection and surface it in the dashboard (`connection.status`), don't crash the game.
- Session cookie: `httpOnly`, `secure`, `sameSite=lax`; CSRF protection on state-changing routes. A streamer is unique per (`platform`, `platform_user_id`).
- Never log tokens, codes, verifiers, cookies or signatures.

## 5. On-demand lifecycle (§12)

- Subscribe when the streamer opens the dashboard or starts a game; unsubscribe after 5 min with no game in progress **and** no dashboard connected. Keep this logic in one place (`realtime/channel-lifecycle.ts`), not spread across routes. Rooms go through the same lifecycle with their `room` adapter.

## 6. Dev and room adapters

- `platform: 'dev'`, exists only with `NODE_ENV=development`, fed from the dashboard's chat simulator. It is the default way to test the game end to end without platforms.
- `platform: 'room'` (§13) is not a platform integration: no OAuth, tokens or subscriptions; its `connect`/`disconnect` only mark the room as listening, and players' guesses come from the room socket. It's registered in every environment. `room` never logs in: `StreamerPlatform` excludes it.

## 7. Tests

- Kick signature verification with valid and invalid fixtures (tampered body, wrong key, missing header).
- Payload parsing fixtures copied from the official docs.
- Twitch session handling (welcome, keepalive timeout, reconnect) with a fake WebSocket server.
- Token encryption round trip and tamper detection.

Then delegate a review to `palabreo-reviewer`.
