// "Entrar con Twitch" (§3, §8): GET /auth/twitch/login sends the browser to Twitch, and Twitch
// sends it back to GET /auth/twitch/callback with a code. The callback checks the `state`,
// exchanges the code, identifies the user, stores the streamer with its tokens encrypted and
// logs them in. Any failure lands on the dashboard's login screen with a reason, never on a
// raw error page.
import type { LoginFailure } from '@palabreo/shared';
import type { FastifyPluginCallback, FastifyReply } from 'fastify';
import { beginOAuth, consumeOAuthState, logIn } from '../auth/session';
import type { TokenCipher } from '../auth/token-cipher';
import { TWITCH_SCOPES, type TwitchOAuthClient } from '../auth/twitch-oauth';
import type { Database } from '../db/client';
import { upsertPlatformStreamer } from '../db/repositories/streamers';
import type { RateLimitHook } from '../http/rate-limit';

export type TwitchAuthRoutesOptions = {
  db: Database;
  /** Null when this server has no Twitch app configured: the login says so. */
  twitch: { oauth: TwitchOAuthClient; cipher: TokenCipher } | null;
  /** The /auth/* group's limit, shared with the other login routes. */
  rateLimit: RateLimitHook;
};

function toLoginScreen(reply: FastifyReply, failure: LoginFailure) {
  return reply.redirect(`/dashboard?login=${failure}`);
}

export const twitchAuthRoutes: FastifyPluginCallback<TwitchAuthRoutesOptions> = (
  app,
  { db, twitch, rateLimit },
  done,
) => {
  const limited = { onRequest: rateLimit };

  app.get('/auth/twitch/login', limited, (request, reply) => {
    if (!twitch) return toLoginScreen(reply, 'unavailable');
    return reply.redirect(twitch.oauth.authorizeUrl(beginOAuth(request, 'twitch').state));
  });

  app.get('/auth/twitch/callback', limited, async (request, reply) => {
    if (!twitch) return toLoginScreen(reply, 'unavailable');
    const query = request.query as Record<string, unknown>;

    // Checked first, also on errors: a callback this browser didn't start is dropped.
    if (!consumeOAuthState(request, 'twitch', query.state)) {
      request.log.warn('twitch login with a missing, expired or foreign state');
      return toLoginScreen(reply, 'failed');
    }
    if (query.error !== undefined) {
      // `access_denied` when the streamer cancels on Twitch.
      return toLoginScreen(reply, query.error === 'access_denied' ? 'denied' : 'failed');
    }
    if (typeof query.code !== 'string' || query.code === '') {
      return toLoginScreen(reply, 'failed');
    }

    try {
      const tokens = await twitch.oauth.exchangeCode(query.code);
      if (!TWITCH_SCOPES.every((scope) => tokens.scopes.includes(scope))) {
        request.log.warn({ scopes: tokens.scopes }, 'twitch login without the required scopes');
        return toLoginScreen(reply, 'failed');
      }
      const user = await twitch.oauth.getUser(tokens.accessToken);
      const streamer = await upsertPlatformStreamer(db, {
        platform: 'twitch',
        platformUserId: user.id,
        login: user.login,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        accessToken: twitch.cipher.encrypt(tokens.accessToken),
        refreshToken: twitch.cipher.encrypt(tokens.refreshToken),
        tokenExpiresAt: tokens.expiresAt,
      });
      logIn(request, streamer.id);
      return await reply.redirect('/dashboard');
    } catch (error) {
      // TwitchApiError carries only the endpoint and status; no token reaches the log.
      request.log.error({ err: error }, 'twitch login failed');
      return toLoginScreen(reply, 'failed');
    }
  });

  done();
};
