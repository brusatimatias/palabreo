// IP rate limiting (§8) for what an anonymous client can hammer before any session or overlay
// token is known: the login routes and the WebSocket upgrade attempts. Chat messages already
// have their own per-user and per-channel limits (adapters/rate-limit.ts); /health and
// /webhooks/* stay out (Render's health check, and Kick's signed deliveries in step 11).
//
// The key is `request.ip`. Behind Render's proxy that is only the client's address when Fastify
// trusts the right number of proxy hops (TRUST_PROXY_HOPS): trusting more would let a client
// pick its own IP through X-Forwarded-For.
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance } from 'fastify';

const MINUTE_MS = 60_000;

/** Every /auth/* route shares one budget per IP: logins, OAuth callbacks and logouts. */
export const AUTH_RATE_LIMIT = { max: 20, timeWindow: MINUTE_MS, groupId: 'auth' };

/**
 * WebSocket upgrades per IP: generous, since one streamer may have OBS, the dashboard and its
 * preview reconnecting at once (with backoff), but enough to stop a flood of upgrades.
 */
export const UPGRADE_RATE_LIMIT = { max: 60, timeWindow: MINUTE_MS, groupId: 'ws' };

export async function registerRateLimit(app: FastifyInstance): Promise<void> {
  await app.register(rateLimit, {
    // Only the routes that opt in through `config.rateLimit`.
    global: false,
    // `request.ip` is undefined when the socket is already gone (and on injected WebSockets):
    // the plugin's own key generator would throw and answer 500.
    keyGenerator: (request) => (request.ip as string | undefined) ?? 'unknown',
    errorResponseBuilder: (_request, context) => ({
      statusCode: context.statusCode,
      error: 'RATE_LIMITED',
      message: `Too many requests, retry in ${context.after}`,
    }),
  });
}
