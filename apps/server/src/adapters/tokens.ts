// A streamer's platform tokens (§8): a valid access token when an adapter needs one, refreshed
// shortly before it expires and stored again, encrypted. Both Twitch and Kick may hand out a new
// refresh token on every refresh, and the old one stops working, so a channel never runs two
// refreshes at once and the new pair is stored before the access token is used.
//
// The database is read only when a token is needed (connect, reconnect, a rejected request),
// never per chat message (§12). A token the platform rejects and can't renew becomes a
// ChatAuthError: the dashboard then asks the streamer to reconnect their account.
import type { TokenCipher } from '../auth/token-cipher';
import { ChatAuthError } from './types';

/** Tokens as stored: encrypted. */
export type StoredTokens = { accessToken: string; refreshToken: string; tokenExpiresAt: Date };

export type TokenStore = {
  find(channelId: string): Promise<StoredTokens | null>;
  save(channelId: string, tokens: StoredTokens): Promise<void>;
};

/** What a platform's refresh returns, in plaintext. */
export type IssuedTokens = { accessToken: string; refreshToken: string; expiresAt: Date };

/** Refresh this long before expiry, so a token never runs out in the middle of a subscribe. */
export const REFRESH_MARGIN_MS = 5 * 60 * 1000;

export type OAuthTokensOptions = {
  store: TokenStore;
  cipher: TokenCipher;
  oauth: { refresh(refreshToken: string): Promise<IssuedTokens> };
  now?: () => number;
};

export type PlatformTokensConfig = {
  /** For error messages: `Twitch`, `Kick`. */
  platform: string;
  /** The platform rejected the refresh token itself (not an outage): log in again. */
  isRejected(error: unknown): boolean;
};

export class OAuthTokens {
  /** One refresh per channel at a time: a rotated refresh token can't be used twice. */
  private readonly refreshing = new Map<string, Promise<string>>();
  protected readonly now: () => number;

  constructor(
    protected readonly options: OAuthTokensOptions,
    private readonly config: PlatformTokensConfig,
  ) {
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
   * share one request. Throws ChatAuthError when the platform rejects the refresh token.
   */
  refresh(channelId: string): Promise<string> {
    const inFlight = this.refreshing.get(channelId);
    if (inFlight) return inFlight;
    const attempt = this.doRefresh(channelId).finally(() => this.refreshing.delete(channelId));
    this.refreshing.set(channelId, attempt);
    return attempt;
  }

  private async doRefresh(channelId: string): Promise<string> {
    const { refreshToken } = await this.load(channelId);
    let tokens;
    try {
      tokens = await this.options.oauth.refresh(refreshToken);
    } catch (error) {
      if (this.config.isRejected(error)) {
        throw new ChatAuthError(`${this.config.platform} rejected the refresh token`);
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
  protected async load(channelId: string) {
    const stored = await this.options.store.find(channelId);
    if (!stored) throw new ChatAuthError(`The streamer has no ${this.config.platform} tokens`);
    try {
      return {
        accessToken: this.options.cipher.decrypt(stored.accessToken),
        refreshToken: this.options.cipher.decrypt(stored.refreshToken),
        expiresAt: stored.tokenExpiresAt.getTime(),
      };
    } catch {
      // Encrypted with another TOKEN_ENCRYPTION_KEY: only a new login can store usable ones.
      throw new ChatAuthError(`The stored ${this.config.platform} tokens cannot be decrypted`);
    }
  }
}
