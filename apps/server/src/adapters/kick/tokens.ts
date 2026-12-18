// The streamers' Kick tokens (§8). Kick rotates the refresh token on every refresh
// (https://docs.kick.com/getting-started/generating-tokens-oauth2-flow), which OAuthTokens
// already handles: one refresh per channel at a time, and the new pair stored before use.
// Kick doesn't require periodic validation like Twitch: a token it rejects shows up as a 401
// on the subscription calls, which refresh once and then fail with ChatAuthError.
import { KickApiError, type KickOAuthClient } from '../../auth/kick-oauth';
import { OAuthTokens, type OAuthTokensOptions } from '../tokens';

export type KickTokensOptions = OAuthTokensOptions & {
  oauth: Pick<KickOAuthClient, 'refresh'>;
};

export class KickTokens extends OAuthTokens {
  constructor(options: KickTokensOptions) {
    super(options, {
      platform: 'Kick',
      // 400 is `invalid_grant` (a used or revoked refresh token), 401 a rejected client.
      isRejected: (error) => error instanceof KickApiError && error.isUnauthorized,
    });
  }
}
