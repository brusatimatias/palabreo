// "Entrar con Kick" (§3, §8): GET /auth/kick/login sends the browser to Kick with a `state` and a
// PKCE challenge, and Kick sends it back to GET /auth/kick/callback with a code. The callback
// checks the `state`, exchanges the code with the PKCE verifier kept in the session, identifies
// the user, stores the streamer with its tokens encrypted and logs them in. Any failure lands on
// the dashboard's login screen with a reason, never on a raw error page.
import type { LoginFailure } from '@palabreo/shared';
import type { FastifyPluginCallback, FastifyReply } from 'fastify';
import { KICK_SCOPES, type KickOAuthClient } from '../auth/kick-oauth';
import { beginOAuth, consumeOAuthState, logIn } from '../auth/session';
import type { TokenCipher } from '../auth/token-cipher';
import type { Database } from '../db/client';
import { upsertPlatformStreamer } from '../db/repositories/streamers';
import type { RateLimitHook } from '../http/rate-limit';

export type KickAuthRoutesOptions = {
  db: Database;
  /** Null when this server has no Kick app configured: the login says so. */
  kick: { oauth: KickOAuthClient; cipher: TokenCipher } | null;
  /** The /auth/* group's limit, shared with the other login routes. */
  rateLimit: RateLimitHook;
};

function toLoginScreen(reply: FastifyReply, failure: LoginFailure) {
  return reply.redirect(`/dashboard?login=${failure}`);
}

export const kickAuthRoutes: FastifyPluginCallback<KickAuthRoutesOptions> = (
  app,
  { db, kick, rateLimit },
  done,
) => {
  const limited = { onRequest: rateLimit };

  app.get('/auth/kick/login', limited, (request, reply) => {
    if (!kick) return toLoginScreen(reply, 'unavailable');
    return reply.redirect(kick.oauth.authorizeUrl(beginOAuth(request, 'kick')));
  });

  app.get('/auth/kick/callback', limited, async (request, reply) => {
    if (!kick) return toLoginScreen(reply, 'unavailable');
    const query = request.query as Record<string, unknown>;

    // Checked first, also on errors: a callback this browser didn't start is dropped.
    const pending = consumeOAuthState(request, 'kick', query.state);
    if (!pending) {
      request.log.warn('kick login with a missing, expired or foreign state');
      return toLoginScreen(reply, 'failed');
    }
    if (query.error !== undefined) {
      // `access_denied` (RFC 6749) when the streamer cancels on Kick.
      return toLoginScreen(reply, query.error === 'access_denied' ? 'denied' : 'failed');
    }
    if (typeof query.code !== 'string' || query.code === '') {
      return toLoginScreen(reply, 'failed');
    }

    try {
      const tokens = await kick.oauth.exchangeCode(query.code, pending.codeVerifier);
      if (!KICK_SCOPES.every((scope) => tokens.scopes.includes(scope))) {
        request.log.warn({ scopes: tokens.scopes }, 'kick login without the required scopes');
        return toLoginScreen(reply, 'failed');
      }
      const user = await kick.oauth.getUser(tokens.accessToken);
      const streamer = await upsertPlatformStreamer(db, {
        platform: 'kick',
        platformUserId: user.id,
        login: user.name,
        displayName: user.name,
        avatarUrl: user.avatarUrl,
        accessToken: kick.cipher.encrypt(tokens.accessToken),
        refreshToken: kick.cipher.encrypt(tokens.refreshToken),
        tokenExpiresAt: tokens.expiresAt,
      });
      logIn(request, streamer.id);
      return await reply.redirect('/dashboard');
    } catch (error) {
      // KickApiError carries only the endpoint and status; no token reaches the log.
      request.log.error({ err: error }, 'kick login failed');
      return toLoginScreen(reply, 'failed');
    }
  });

  done();
};
