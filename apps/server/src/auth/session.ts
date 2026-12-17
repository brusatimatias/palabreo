// Session cookie (§8): signed and encrypted with SESSION_SECRET, holding only the streamer id,
// so requests don't need a sessions table or a database query to know who is logged in.
import secureSession from '@fastify/secure-session';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomBytes, timingSafeEqual } from 'node:crypto';

declare module '@fastify/secure-session' {
  interface SessionData {
    streamerId: string;
    /** An OAuth login in progress: its `state` and when it started (§8). */
    oauth: { state: string; startedAt: number };
  }
}

/** Twitch's authorization codes last 10 minutes; a login older than that can't finish. */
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

/**
 * Starts an OAuth login: a random `state` kept in the (encrypted) session cookie. The callback
 * is a GET the Origin check doesn't cover, so this is what ties it to this browser (§8).
 */
export function beginOAuth(request: FastifyRequest, now = Date.now()): string {
  const state = randomBytes(32).toString('base64url');
  request.session.set('oauth', { state, startedAt: now });
  return state;
}

/** Whether `state` is the one this browser's login started with; usable once. */
export function consumeOAuthState(
  request: FastifyRequest,
  state: unknown,
  now = Date.now(),
): boolean {
  const pending = request.session.get('oauth');
  request.session.set('oauth', undefined);
  if (!pending || typeof state !== 'string') return false;
  if (now - pending.startedAt > OAUTH_STATE_TTL_MS) return false;
  const expected = Buffer.from(pending.state);
  const received = Buffer.from(state);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function logIn(request: FastifyRequest, streamerId: string): void {
  request.session.regenerate();
  request.session.set('streamerId', streamerId);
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
