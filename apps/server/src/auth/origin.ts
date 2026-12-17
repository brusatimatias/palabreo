// CSRF protection (§8): a request that changes state must come from the app's own origin.
// Together with the `sameSite=lax` cookie this blocks cross-site forms and fetches without
// CSRF tokens. Kick's webhooks are server-to-server and are verified by signature instead.
import type { FastifyInstance, FastifyRequest } from 'fastify';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const EXEMPT_PREFIXES = ['/webhooks/'];

/** Whether the request's `Origin` header is the app's own (PUBLIC_BASE_URL). */
export function hasAllowedOrigin(request: FastifyRequest, allowedOrigin: string): boolean {
  return request.headers.origin === allowedOrigin;
}

export function registerOriginCheck(app: FastifyInstance, publicBaseUrl: string): void {
  const allowedOrigin = new URL(publicBaseUrl).origin;
  app.addHook('onRequest', async (request, reply) => {
    if (SAFE_METHODS.has(request.method)) return;
    if (EXEMPT_PREFIXES.some((prefix) => request.url.startsWith(prefix))) return;
    if (!hasAllowedOrigin(request, allowedOrigin)) {
      await reply.code(403).send({ error: 'FORBIDDEN_ORIGIN' });
    }
  });
}
