// Kick OAuth 2.1 (authorization code + PKCE) and the call that identifies the streamer (§3, §8).
// Endpoints and fields as documented on docs.kick.com (checked 2026-12-17):
// - https://docs.kick.com/getting-started/generating-tokens-oauth2-flow
// - https://docs.kick.com/getting-started/scopes
// - https://docs.kick.com/apis/users
// The app access token (client_credentials) is on the OAuth flow page too (checked 2026-12-18).
// The OAuth server (id.kick.com) and the API (api.kick.com) are different hosts. Every response
// is parsed with Zod. Tokens never reach logs or error messages.
import { z } from 'zod';

export const KICK_AUTHORIZE_URL = 'https://id.kick.com/oauth/authorize';
export const KICK_TOKEN_URL = 'https://id.kick.com/oauth/token';
export const KICK_INTROSPECT_URL = 'https://id.kick.com/oauth/token/introspect';
export const KICK_USERS_URL = 'https://api.kick.com/public/v1/users';

/** The streamer's profile, and subscribing to their channel's chat (`chat.message.sent`). */
export const KICK_SCOPES = ['user:read', 'events:subscribe'] as const;

/** Kick can be slow, but a login or refresh mustn't hang forever. */
const REQUEST_TIMEOUT_MS = 10_000;

export type KickConfig = { clientId: string; clientSecret: string; redirectUri: string };

/** OAuth scopes come space-separated (RFC 6749); an array is accepted too, to be safe. */
const scopesSchema = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((scope) =>
    Array.isArray(scope) ? scope : (scope ?? '').split(' ').filter((s) => s !== ''),
  );

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().int().positive(),
  scope: scopesSchema,
});

export type KickTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
  scopes: string[];
};

/** client_credentials: no refresh token; the docs don't give the expiry unit, assumed seconds. */
const appTokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive().optional(),
});

export type KickAppToken = { accessToken: string; expiresAt: Date | null };

const usersResponseSchema = z.object({
  data: z
    .array(
      z.object({
        user_id: z.number().int().positive(),
        name: z.string().min(1),
        profile_picture: z.string().nullish(),
      }),
    )
    .min(1),
});

export type KickUser = {
  /** Also the broadcaster id of their channel, for the chat subscription. */
  id: string;
  /** Kick has a single user name; it is both the login and the display name. */
  name: string;
  avatarUrl: string | null;
};

const introspectResponseSchema = z.object({
  data: z.object({
    active: z.boolean(),
    scope: scopesSchema,
    /** Expiry as a Unix timestamp in seconds. */
    exp: z.number().int().optional(),
  }),
});

/** A Kick request that failed; only the status and endpoint, never a token. */
export class KickApiError extends Error {
  constructor(
    readonly endpoint: string,
    readonly status: number,
  ) {
    super(`Kick ${endpoint} answered ${status}`);
    this.name = 'KickApiError';
  }

  /** The token or refresh token is no longer valid: the streamer has to log in again. */
  get isUnauthorized(): boolean {
    return this.status === 400 || this.status === 401;
  }
}

export type KickOAuthClient = ReturnType<typeof createKickOAuth>;

export function createKickOAuth(
  config: KickConfig,
  { fetch: fetchImpl = fetch, now = Date.now }: { fetch?: typeof fetch; now?: () => number } = {},
) {
  async function postToken(endpoint: string, form: Record<string, string>) {
    const response = await fetchImpl(KICK_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new KickApiError(endpoint, response.status);
    const parsed = tokenResponseSchema.parse(await response.json());
    return {
      accessToken: parsed.access_token,
      refreshToken: parsed.refresh_token,
      expiresAt: new Date(now() + parsed.expires_in * 1000),
      scopes: parsed.scope,
    } satisfies KickTokens;
  }

  return {
    /** Where "Entrar con Kick" sends the browser; `state` and the PKCE challenge tie it here. */
    authorizeUrl({ state, codeChallenge }: { state: string; codeChallenge: string }): string {
      const url = new URL(KICK_AUTHORIZE_URL);
      url.search = new URLSearchParams({
        client_id: config.clientId,
        response_type: 'code',
        redirect_uri: config.redirectUri,
        state,
        scope: KICK_SCOPES.join(' '),
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      }).toString();
      return url.toString();
    },

    async exchangeCode(code: string, codeVerifier: string): Promise<KickTokens> {
      return postToken('token', {
        grant_type: 'authorization_code',
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        code_verifier: codeVerifier,
        code,
      });
    },

    /** A new access token and a new refresh token (Kick rotates both): store both (§8). */
    async refresh(refreshToken: string): Promise<KickTokens> {
      return postToken('refresh', {
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: config.clientId,
        client_secret: config.clientSecret,
      });
    },

    /**
     * An app access token (client_credentials), for the app's own event subscriptions: listing
     * and deleting them across channels (§12).
     */
    async appAccessToken(): Promise<KickAppToken> {
      const response = await fetchImpl(KICK_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: config.clientId,
          client_secret: config.clientSecret,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) throw new KickApiError('app token', response.status);
      const parsed = appTokenResponseSchema.parse(await response.json());
      return {
        accessToken: parsed.access_token,
        expiresAt:
          parsed.expires_in === undefined ? null : new Date(now() + parsed.expires_in * 1000),
      };
    },

    /** Whether the token is still active, and its scopes. Null when Kick rejects it (401). */
    async introspect(accessToken: string) {
      const response = await fetchImpl(KICK_INTROSPECT_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.status === 401) return null;
      if (!response.ok) throw new KickApiError('introspect', response.status);
      const { data } = introspectResponseSchema.parse(await response.json());
      if (!data.active) return null;
      return {
        scopes: data.scope,
        expiresAt: data.exp === undefined ? null : new Date(data.exp * 1000),
      };
    },

    /** The user the token belongs to (no `id` parameter: the token's own user). */
    async getUser(accessToken: string): Promise<KickUser> {
      const response = await fetchImpl(KICK_USERS_URL, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) throw new KickApiError('users', response.status);
      const [user] = usersResponseSchema.parse(await response.json()).data;
      if (!user) throw new Error('Kick returned no user for the token');
      return {
        id: String(user.user_id),
        name: user.name,
        avatarUrl: user.profile_picture || null,
      };
    },
  };
}
