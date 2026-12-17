import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  REFRESH_MARGIN_MS,
  type StoredTokens,
  TwitchTokens,
  VALIDATE_INTERVAL_MS,
} from '../../../src/adapters/twitch/tokens';
import { ChatAuthError } from '../../../src/adapters/types';
import { createTokenCipher } from '../../../src/auth/token-cipher';
import { TwitchApiError, type TwitchTokens as IssuedTokens } from '../../../src/auth/twitch-oauth';
import { TEST_TOKEN_KEY } from '../../helpers/app';

const cipher = createTokenCipher(TEST_TOKEN_KEY);
const NOW = Date.UTC(2026, 11, 17, 12);
const CHANNEL = 'channel-1';

type Validation = { userId: string; scopes: string[]; expiresIn: number } | null;

function issued(access: string, refresh: string, expiresInMs = 4 * 3600_000): IssuedTokens {
  return {
    accessToken: access,
    refreshToken: refresh,
    expiresAt: new Date(NOW + expiresInMs),
    scopes: ['user:read:chat'],
  };
}

function setup({ expiresInMs = 4 * 3600_000 } = {}) {
  let stored: StoredTokens | null = {
    accessToken: cipher.encrypt('access-1'),
    refreshToken: cipher.encrypt('refresh-1'),
    tokenExpiresAt: new Date(NOW + expiresInMs),
  };
  const store = {
    find: vi.fn(() => Promise.resolve(stored)),
    save: vi.fn((_channelId: string, tokens: StoredTokens) => {
      stored = tokens;
      return Promise.resolve();
    }),
  };
  const oauth = {
    refresh: vi.fn((_refreshToken: string) => Promise.resolve(issued('access-2', 'refresh-2'))),
    validate: vi.fn((_accessToken: string): Promise<Validation> =>
      Promise.resolve({ userId: '1', scopes: ['user:read:chat'], expiresIn: 3600 }),
    ),
  };
  const errors: unknown[] = [];
  const tokens = new TwitchTokens({
    store,
    cipher,
    oauth,
    onError: (_channelId, error) => errors.push(error),
    now: () => NOW,
  });
  return {
    tokens,
    store,
    oauth,
    errors,
    stored: () => stored,
    clear: () => (stored = null),
    set: (value: StoredTokens) => (stored = value),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('TwitchTokens', () => {
  it('hands out the stored token while it is far from expiry', async () => {
    const { tokens, oauth } = setup();
    expect(await tokens.accessToken(CHANNEL)).toBe('access-1');
    expect(oauth.refresh).not.toHaveBeenCalled();
  });

  it('refreshes within the margin and stores both rotated tokens, encrypted', async () => {
    const { tokens, oauth, stored } = setup({ expiresInMs: REFRESH_MARGIN_MS - 1 });
    expect(await tokens.accessToken(CHANNEL)).toBe('access-2');
    expect(oauth.refresh).toHaveBeenCalledWith('refresh-1');

    const saved = stored();
    expect(saved?.accessToken).not.toContain('access-2');
    expect(cipher.decrypt(saved?.accessToken ?? '')).toBe('access-2');
    expect(cipher.decrypt(saved?.refreshToken ?? '')).toBe('refresh-2');
    expect(saved?.tokenExpiresAt).toEqual(new Date(NOW + 4 * 3600_000));
    // The next call uses the stored one.
    expect(await tokens.accessToken(CHANNEL)).toBe('access-2');
    expect(oauth.refresh).toHaveBeenCalledTimes(1);
  });

  it('shares one refresh between concurrent callers: a rotated refresh token works once', async () => {
    const { tokens, oauth } = setup();
    const results = await Promise.all([tokens.refresh(CHANNEL), tokens.refresh(CHANNEL)]);
    expect(results).toEqual(['access-2', 'access-2']);
    expect(oauth.refresh).toHaveBeenCalledTimes(1);

    // Once done, a later refresh is a new request.
    await tokens.refresh(CHANNEL);
    expect(oauth.refresh).toHaveBeenCalledTimes(2);
  });

  it('turns a rejected refresh token into ChatAuthError, other failures pass through', async () => {
    const { tokens, oauth, store } = setup();
    oauth.refresh.mockRejectedValueOnce(new TwitchApiError('refresh', 400));
    await expect(tokens.refresh(CHANNEL)).rejects.toBeInstanceOf(ChatAuthError);

    oauth.refresh.mockRejectedValueOnce(new TwitchApiError('refresh', 503));
    const error = await tokens.refresh(CHANNEL).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TwitchApiError);
    expect(error).not.toBeInstanceOf(ChatAuthError);
    expect(store.save).not.toHaveBeenCalled();
  });

  it('asks for a new login when there are no tokens or they cannot be decrypted', async () => {
    const { tokens, clear, set } = setup();
    clear();
    await expect(tokens.accessToken(CHANNEL)).rejects.toBeInstanceOf(ChatAuthError);

    const other = createTokenCipher(Buffer.alloc(32, 9).toString('base64'));
    set({
      accessToken: other.encrypt('a'),
      refreshToken: other.encrypt('r'),
      tokenExpiresAt: new Date(NOW + 3600_000),
    });
    await expect(tokens.accessToken(CHANNEL)).rejects.toBeInstanceOf(ChatAuthError);
  });

  it('validates the token with Twitch and refreshes it when it is no longer valid', async () => {
    const { tokens, oauth } = setup();
    expect(await tokens.validate(CHANNEL)).toBe('access-1');
    expect(oauth.validate).toHaveBeenCalledWith('access-1');
    expect(oauth.refresh).not.toHaveBeenCalled();

    oauth.validate.mockResolvedValueOnce(null);
    expect(await tokens.validate(CHANNEL)).toBe('access-2');
  });

  it('validates hourly while watched, and reports a lost authorization once', async () => {
    vi.useFakeTimers();
    const { tokens, oauth, errors } = setup();
    const lost = vi.fn();
    tokens.watch(CHANNEL, lost);

    await vi.advanceTimersByTimeAsync(VALIDATE_INTERVAL_MS - 1);
    expect(oauth.validate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(oauth.validate).toHaveBeenCalledTimes(1);

    // Twitch down: logged, and tried again the next hour.
    oauth.validate.mockRejectedValueOnce(new TwitchApiError('validate', 503));
    await vi.advanceTimersByTimeAsync(VALIDATE_INTERVAL_MS);
    expect(errors).toHaveLength(1);
    expect(lost).not.toHaveBeenCalled();

    // Revoked and not renewable: reported, and the watch stops.
    oauth.validate.mockResolvedValue(null);
    oauth.refresh.mockRejectedValue(new TwitchApiError('refresh', 400));
    await vi.advanceTimersByTimeAsync(VALIDATE_INTERVAL_MS);
    expect(lost).toHaveBeenCalledWith(expect.any(ChatAuthError));
    await vi.advanceTimersByTimeAsync(3 * VALIDATE_INTERVAL_MS);
    expect(lost).toHaveBeenCalledTimes(1);
    expect(oauth.validate).toHaveBeenCalledTimes(3);
  });

  it('stops validating on unwatch and stopAll', async () => {
    vi.useFakeTimers();
    const { tokens, oauth } = setup();
    tokens.watch('a', vi.fn());
    tokens.watch('b', vi.fn());
    tokens.unwatch('a');
    await vi.advanceTimersByTimeAsync(VALIDATE_INTERVAL_MS);
    expect(oauth.validate).toHaveBeenCalledTimes(1);

    tokens.stopAll();
    await vi.advanceTimersByTimeAsync(VALIDATE_INTERVAL_MS);
    expect(oauth.validate).toHaveBeenCalledTimes(1);
  });
});
