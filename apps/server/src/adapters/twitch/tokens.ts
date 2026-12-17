// The streamers' Twitch tokens (§8): a valid access token when the adapter needs one, refreshed
// shortly before it expires and stored again (Twitch may rotate the refresh token too), and
// validated every hour while the channel is in use, as Twitch requires
// (https://dev.twitch.tv/docs/authentication/validate-tokens/).
//
// The database is read only when a token is needed (connect, reconnect, hourly validation),
// never per chat message (§12). A token Twitch rejects and can't renew becomes a ChatAuthError:
// the dashboard then asks the streamer to reconnect their account.
import type { TokenCipher } from '../../auth/token-cipher';
import { TwitchApiError, type TwitchOAuthClient } from '../../auth/twitch-oauth';
import { ChatAuthError } from '../types';

/** Tokens as stored: encrypted. */
export type StoredTokens = { accessToken: string; refreshToken: string; tokenExpiresAt: Date };

export type TokenStore = {
  find(channelId: string): Promise<StoredTokens | null>;
  save(channelId: string, tokens: StoredTokens): Promise<void>;
};

/** Refresh this long before expiry, so a token never runs out in the middle of a subscribe. */
export const REFRESH_MARGIN_MS = 5 * 60 * 1000;
/** Twitch: validate at startup and hourly thereafter. */
export const VALIDATE_INTERVAL_MS = 60 * 60 * 1000;

export type TwitchTokensOptions = {
  store: TokenStore;
  cipher: TokenCipher;
  oauth: Pick<TwitchOAuthClient, 'refresh' | 'validate'>;
  /** A validation that failed for another reason (Twitch down): logged, retried next hour. */
  onError: (channelId: string, error: unknown) => void;
  now?: () => number;
};

export class TwitchTokens {
  /** One refresh per channel at a time: a rotated refresh token can't be used twice. */
  private readonly refreshing = new Map<string, Promise<string>>();
  private readonly watched = new Map<string, ReturnType<typeof setInterval>>();
  private readonly now: () => number;

  constructor(private readonly options: TwitchTokensOptions) {
    this.now = options.now ?? Date.now;
  }

  /** A usable access token: the stored one, or a fresh one when it is about to expire. */
  async accessToken(channelId: string): Promise<string> {
    const stored = await this.load(channelId);
    if (stored.expiresAt - this.now() > REFRESH_MARGIN_MS) return stored.accessToken;
    return this.refresh(channelId);
  }

  /**
   * A new access token from the refresh token, stored before it is returned. Concurrent calls
   * share one request. Throws ChatAuthError when Twitch rejects the refresh token.
   */
  refresh(channelId: string): Promise<string> {
    const inFlight = this.refreshing.get(channelId);
    if (inFlight) return inFlight;
    const attempt = this.doRefresh(channelId).finally(() => this.refreshing.delete(channelId));
    this.refreshing.set(channelId, attempt);
    return attempt;
  }

  /**
   * Checks the current token with Twitch (at connect and hourly). An invalid one is refreshed;
   * returns the token to use. Throws ChatAuthError when neither works.
   */
  async validate(channelId: string): Promise<string> {
    const { accessToken } = await this.load(channelId);
    const valid = await this.options.oauth.validate(accessToken);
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
          this.options.onError(channelId, error);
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

  private async doRefresh(channelId: string): Promise<string> {
    const { refreshToken } = await this.load(channelId);
    let tokens;
    try {
      tokens = await this.options.oauth.refresh(refreshToken);
    } catch (error) {
      if (error instanceof TwitchApiError && error.isUnauthorized) {
        throw new ChatAuthError('Twitch rejected the refresh token');
      }
      throw error;
    }
    const { cipher } = this.options;
    await this.options.store.save(channelId, {
      accessToken: cipher.encrypt(tokens.accessToken),
      refreshToken: cipher.encrypt(tokens.refreshToken),
      tokenExpiresAt: tokens.expiresAt,
    });
    return tokens.accessToken;
  }

  /** The stored tokens, decrypted. Missing or undecryptable tokens mean logging in again. */
  private async load(channelId: string) {
    const stored = await this.options.store.find(channelId);
    if (!stored) throw new ChatAuthError('The streamer has no Twitch tokens');
    try {
      return {
        accessToken: this.options.cipher.decrypt(stored.accessToken),
        refreshToken: this.options.cipher.decrypt(stored.refreshToken),
        expiresAt: stored.tokenExpiresAt.getTime(),
      };
    } catch {
      // Encrypted with another TOKEN_ENCRYPTION_KEY: only a new login can store usable ones.
      throw new ChatAuthError('The stored Twitch tokens cannot be decrypted');
    }
  }
}
