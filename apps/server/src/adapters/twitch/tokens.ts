// The streamers' Twitch tokens (§8): refreshed and stored like every platform's (OAuthTokens),
// and also validated every hour while the channel is in use, as Twitch requires
// (https://dev.twitch.tv/docs/authentication/validate-tokens/).
import { TwitchApiError, type TwitchOAuthClient } from '../../auth/twitch-oauth';
import { OAuthTokens, type OAuthTokensOptions } from '../tokens';
import { ChatAuthError } from '../types';

export { REFRESH_MARGIN_MS, type StoredTokens, type TokenStore } from '../tokens';

/** Twitch: validate at startup and hourly thereafter. */
export const VALIDATE_INTERVAL_MS = 60 * 60 * 1000;

export type TwitchTokensOptions = OAuthTokensOptions & {
  oauth: Pick<TwitchOAuthClient, 'refresh' | 'validate'>;
  /** A validation that failed for another reason (Twitch down): logged, retried next hour. */
  onError: (channelId: string, error: unknown) => void;
};

export class TwitchTokens extends OAuthTokens {
  private readonly watched = new Map<string, ReturnType<typeof setInterval>>();

  constructor(private readonly twitch: TwitchTokensOptions) {
    super(twitch, {
      platform: 'Twitch',
      isRejected: (error) => error instanceof TwitchApiError && error.isUnauthorized,
    });
  }

  /**
   * Checks the current token with Twitch (at connect and hourly). An invalid one is refreshed;
   * returns the token to use. Throws ChatAuthError when neither works.
   */
  async validate(channelId: string): Promise<string> {
    const { accessToken } = await this.load(channelId);
    const valid = await this.twitch.oauth.validate(accessToken);
    return valid ? accessToken : this.refresh(channelId);
  }

  /** Validates the channel's token every hour while it is in use; `onAuthLost` if it fails. */
  watch(channelId: string, onAuthLost: (error: ChatAuthError) => void): void {
    this.unwatch(channelId);
    const timer = setInterval(() => {
      this.validate(channelId).catch((error: unknown) => {
        if (error instanceof ChatAuthError) {
          this.unwatch(channelId);
          onAuthLost(error);
        } else {
          this.twitch.onError(channelId, error);
        }
      });
    }, VALIDATE_INTERVAL_MS);
    // Never keep the process alive just for this.
    timer.unref?.();
    this.watched.set(channelId, timer);
  }

  unwatch(channelId: string): void {
    const timer = this.watched.get(channelId);
    if (timer) clearInterval(timer);
    this.watched.delete(channelId);
  }

  stopAll(): void {
    for (const channelId of [...this.watched.keys()]) this.unwatch(channelId);
  }
}
