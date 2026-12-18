// The app access token (client_credentials) Kick accepts for listing and deleting this app's
// event subscriptions (https://docs.kick.com/events/subscribe-to-events, checked 2026-12-18).
// Kept in memory only and renewed shortly before it expires; never stored or logged.
import type { KickAppToken, KickOAuthClient } from '../../auth/kick-oauth';

/** Renewed this long before Kick says it expires. */
const EXPIRY_MARGIN_MS = 60_000;

/** When Kick gives no expiry, the token is asked for again after this long. */
const DEFAULT_LIFETIME_MS = 60 * 60_000;

export type KickAppTokenProvider = {
  /** A valid app token, asked for once and shared by concurrent callers. */
  get(): Promise<string>;
  /** Drops the cached token (Kick answered 401 with it). */
  invalidate(): void;
};

export function createKickAppTokenProvider(
  oauth: Pick<KickOAuthClient, 'appAccessToken'>,
  now: () => number = Date.now,
): KickAppTokenProvider {
  let cached: { accessToken: string; renewAt: number } | null = null;
  let pending: Promise<string> | null = null;

  function renewAt(token: KickAppToken, issuedAt: number): number {
    const expiresAt = token.expiresAt?.getTime() ?? issuedAt + DEFAULT_LIFETIME_MS;
    return Math.max(issuedAt, expiresAt - EXPIRY_MARGIN_MS);
  }

  return {
    get() {
      if (cached && now() < cached.renewAt) return Promise.resolve(cached.accessToken);
      pending ??= (async () => {
        const issuedAt = now();
        try {
          const token = await oauth.appAccessToken();
          cached = { accessToken: token.accessToken, renewAt: renewAt(token, issuedAt) };
          return token.accessToken;
        } finally {
          pending = null;
        }
      })();
      return pending;
    },
    invalidate() {
      cached = null;
    },
  };
}
