// Twitch OAuth (authorization code grant) and the Helix call that identifies the streamer
// (§3, §8). Endpoints and fields as documented on dev.twitch.tv (checked 2026-12-17):
// - https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/
// - https://dev.twitch.tv/docs/authentication/refresh-tokens/
// - https://dev.twitch.tv/docs/authentication/validate-tokens/
// - https://dev.twitch.tv/docs/api/reference/users
// Every response is parsed with Zod. Tokens never reach logs or error messages.
import { z } from 'zod';

export const TWITCH_AUTHORIZE_URL = 'https://id.twitch.tv/oauth2/authorize';
export const TWITCH_TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
export const TWITCH_VALIDATE_URL = 'https://id.twitch.tv/oauth2/validate';
export const TWITCH_USERS_URL = 'https://api.twitch.tv/helix/users';

/** Reading the streamer's own chat through EventSub `channel.chat.message` needs only this. */
export const TWITCH_SCOPES = ['user:read:chat'] as const;

/** Twitch can be slow, but a login or refresh mustn't hang forever. */
const REQUEST_TIMEOUT_MS = 10_000;

export type TwitchConfig = { clientId: string; clientSecret: string; redirectUri: string };

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().int().positive(),
  scope: z.array(z.string()).default([]),
});

export type TwitchTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
  scopes: string[];
};

const usersResponseSchema = z.object({
  data: z
    .array(
      z.object({
        id: z.string().min(1),
        login: z.string().min(1),
        display_name: z.string().min(1),
        profile_image_url: z.string().optional(),
      }),
    )
    .min(1),
});

export type TwitchUser = {
  id: string;
  login: string;
  displayName: string;
  avatarUrl: string | null;
};

const validateResponseSchema = z.object({
  client_id: z.string(),
  user_id: z.string(),
  scopes: z.array(z.string()).nullable(),
  expires_in: z.number().int(),
});

/** A Twitch request that failed; only the status and endpoint, never a token. */
export class TwitchApiError extends Error {
  constructor(
    readonly endpoint: string,
    readonly status: number,
  ) {
    super(`Twitch ${endpoint} answered ${status}`);
    this.name = 'TwitchApiError';
  }

  /** The token or refresh token is no longer valid: the streamer has to log in again. */
  get isUnauthorized(): boolean {
    return this.status === 400 || this.status === 401;
  }
}

export type TwitchOAuthClient = ReturnType<typeof createTwitchOAuth>;

export function createTwitchOAuth(
  config: TwitchConfig,
  { fetch: fetchImpl = fetch, now = Date.now }: { fetch?: typeof fetch; now?: () => number } = {},
) {
  async function post(endpoint: string, url: string, form: Record<string, string>) {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new TwitchApiError(endpoint, response.status);
    const json: unknown = await response.json();
    return json;
  }

  function toTokens(json: unknown): TwitchTokens {
    const parsed = tokenResponseSchema.parse(json);
    return {
      accessToken: parsed.access_token,
      refreshToken: parsed.refresh_token,
      expiresAt: new Date(now() + parsed.expires_in * 1000),
      scopes: parsed.scope,
    };
  }

  return {
    /** Where "Entrar con Twitch" sends the browser; `state` ties the callback to this login. */
    authorizeUrl(state: string): string {
      const url = new URL(TWITCH_AUTHORIZE_URL);
      url.search = new URLSearchParams({
        client_id: config.clientId,
        redirect_uri: config.redirectUri,
        response_type: 'code',
        scope: TWITCH_SCOPES.join(' '),
        state,
      }).toString();
      return url.toString();
    },

    async exchangeCode(code: string): Promise<TwitchTokens> {
      return toTokens(
        await post('token', TWITCH_TOKEN_URL, {
          client_id: config.clientId,
          client_secret: config.clientSecret,
          code,
          grant_type: 'authorization_code',
          redirect_uri: config.redirectUri,
        }),
      );
    },

    /** A new access token; the refresh token may change too, so store both (§8). */
    async refresh(refreshToken: string): Promise<TwitchTokens> {
      return toTokens(
        await post('refresh', TWITCH_TOKEN_URL, {
          client_id: config.clientId,
          client_secret: config.clientSecret,
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
        }),
      );
    },

    /**
     * Twitch requires validating every token at startup and hourly. Null when the token is no
     * longer valid (401).
     */
    async validate(accessToken: string) {
      const response = await fetchImpl(TWITCH_VALIDATE_URL, {
        headers: { Authorization: `OAuth ${accessToken}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.status === 401) return null;
      if (!response.ok) throw new TwitchApiError('validate', response.status);
      const parsed = validateResponseSchema.parse(await response.json());
      return { userId: parsed.user_id, scopes: parsed.scopes ?? [], expiresIn: parsed.expires_in };
    },

    /** The user the token belongs to (no parameters: the token's own user). */
    async getUser(accessToken: string): Promise<TwitchUser> {
      const response = await fetchImpl(TWITCH_USERS_URL, {
        headers: { Authorization: `Bearer ${accessToken}`, 'Client-Id': config.clientId },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) throw new TwitchApiError('users', response.status);
      const [user] = usersResponseSchema.parse(await response.json()).data;
      if (!user) throw new Error('Twitch returned no user for the token');
      return {
        id: user.id,
        login: user.login,
        displayName: user.display_name,
        avatarUrl: user.profile_image_url || null,
      };
    },
  };
}
