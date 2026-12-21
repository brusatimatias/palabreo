// Session cookie (§8): signed and encrypted with SESSION_SECRET, holding only the streamer id,
// so requests don't need a sessions table or a database query to know who is logged in.
import secureSession from '@fastify/secure-session';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { StreamerPlatform } from '@palabreo/shared';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

declare module '@fastify/secure-session' {
  interface SessionData {
    streamerId: string;
    /**
     * An OAuth login in progress (§8): which platform, its `state`, the PKCE verifier (Kick's
     * OAuth 2.1 requires PKCE; Twitch ignores it) and when it started.
     */
    oauth: { platform: StreamerPlatform; state: string; codeVerifier: string; startedAt: number };
  }
}

/** Authorization codes last about 10 minutes; a login older than that can't finish. */
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export const SESSION_COOKIE = 'palabreo_session';
const SESSION_DAYS = 30;
// Fixed and public on purpose: the secret is what must stay private.
const SESSION_SALT = 'palabreo-session';

export async function registerSession(
  app: FastifyInstance,
  { secret, secure }: { secret: string; secure: boolean },
): Promise<void> {
  await app.register(secureSession, {
    secret,
    salt: SESSION_SALT,
    cookieName: SESSION_COOKIE,
    expiry: SESSION_DAYS * 24 * 60 * 60,
    cookie: {
      path: '/',
      httpOnly: true,
      // Locally the app runs on plain http://localhost.
      secure,
      sameSite: 'lax',
      maxAge: SESSION_DAYS * 24 * 60 * 60,
    },
  });
}

/** PKCE S256 (RFC 7636): the challenge sent to the authorize URL for a verifier. */
export function pkceChallenge(codeVerifier: string): string {
  return createHash('sha256').update(codeVerifier).digest('base64url');
}

export type OAuthStart = { state: string; codeChallenge: string };

/**
 * Starts an OAuth login: a random `state` and PKCE verifier kept in the (encrypted) session
 * cookie. The callback is a GET the Origin check doesn't cover, so the state is what ties it to
 * this browser (§8); the verifier never leaves the server, only its challenge does.
 */
export function beginOAuth(
  request: FastifyRequest,
  platform: StreamerPlatform,
  now = Date.now(),
): OAuthStart {
  const state = randomBytes(32).toString('base64url');
  // 43 characters, the minimum RFC 7636 allows, from 32 random bytes.
  const codeVerifier = randomBytes(32).toString('base64url');
  request.session.set('oauth', { platform, state, codeVerifier, startedAt: now });
  return { state, codeChallenge: pkceChallenge(codeVerifier) };
}

/**
 * The login this browser started on `platform`, if `state` is its state: its PKCE verifier.
 * Usable once; null for a missing, expired, foreign or other-platform state.
 */
export function consumeOAuthState(
  request: FastifyRequest,
  platform: StreamerPlatform,
  state: unknown,
  now = Date.now(),
): { codeVerifier: string } | null {
  const pending = request.session.get('oauth');
  request.session.set('oauth', undefined);
  if (!pending || typeof state !== 'string') return null;
  if (pending.platform !== platform) return null;
  if (now - pending.startedAt > OAUTH_STATE_TTL_MS) return null;
  const expected = Buffer.from(pending.state);
  const received = Buffer.from(state);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  return { codeVerifier: pending.codeVerifier };
}

export function logIn(request: FastifyRequest, streamerId: string): void {
  request.session.regenerate();
  request.session.set('streamerId', streamerId);
}

/**
 * Sends the session cookie again with a fresh timestamp, so it lasts SESSION_DAYS from now: the
 * session expires 30 days after the last visit, not after the login (§8).
 */
export function renewSession(request: FastifyRequest): void {
  request.session.touch();
}

export function logOut(request: FastifyRequest): void {
  request.session.delete();
}

/** The logged-in streamer's id, if any. */
export function sessionStreamerId(request: FastifyRequest): string | undefined {
  return request.session.get('streamerId');
}

/** preHandler for routes that need a logged-in streamer: 401 otherwise. */
export async function requireSession(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!sessionStreamerId(request)) {
    await reply.code(401).send({ error: 'UNAUTHORIZED' });
  }
}

/** The streamer id of a request that went through `requireSession`. */
export function currentStreamerId(request: FastifyRequest): string {
  const id = sessionStreamerId(request);
  if (!id) throw new Error('currentStreamerId used on a route without requireSession');
  return id;
}
