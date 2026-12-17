// Session cookie (§8): signed and encrypted with SESSION_SECRET, holding only the streamer id,
// so requests don't need a sessions table or a database query to know who is logged in.
import secureSession from '@fastify/secure-session';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

declare module '@fastify/secure-session' {
  interface SessionData {
    streamerId: string;
  }
}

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
