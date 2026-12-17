import { describe, expect, it, vi } from 'vitest';
import { KickTokens } from '../../../src/adapters/kick/tokens';
import { REFRESH_MARGIN_MS, type StoredTokens } from '../../../src/adapters/tokens';
import { ChatAuthError } from '../../../src/adapters/types';
import { KickApiError } from '../../../src/auth/kick-oauth';
import { createTokenCipher } from '../../../src/auth/token-cipher';
import { TEST_TOKEN_KEY } from '../../helpers/app';

const cipher = createTokenCipher(TEST_TOKEN_KEY);
const NOW = Date.UTC(2026, 11, 17, 12);
const CHANNEL = 'channel-1';

function setup({ expiresInMs = 2 * 3600_000 } = {}) {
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
  let n = 1;
  const oauth = {
    refresh: vi.fn((_refreshToken: string) => {
      n += 1;
      return Promise.resolve({
        accessToken: `access-${n}`,
        refreshToken: `refresh-${n}`,
        expiresAt: new Date(NOW + 2 * 3600_000),
        scopes: ['user:read', 'events:subscribe'],
      });
    }),
  };
  const tokens = new KickTokens({ store, cipher, oauth, now: () => NOW });
  return { tokens, store, oauth, stored: () => stored, clear: () => (stored = null) };
}

describe('KickTokens', () => {
  it('hands out the stored token while it is far from expiry', async () => {
    const { tokens, oauth } = setup();
    expect(await tokens.accessToken(CHANNEL)).toBe('access-1');
    expect(oauth.refresh).not.toHaveBeenCalled();
  });

  it('refreshes within the margin and stores the rotated pair, encrypted', async () => {
    const { tokens, oauth, stored } = setup({ expiresInMs: REFRESH_MARGIN_MS - 1 });
    expect(await tokens.accessToken(CHANNEL)).toBe('access-2');
    expect(oauth.refresh).toHaveBeenCalledWith('refresh-1');
    expect(cipher.decrypt(stored()?.accessToken ?? '')).toBe('access-2');
    expect(cipher.decrypt(stored()?.refreshToken ?? '')).toBe('refresh-2');
    expect(stored()?.refreshToken).not.toContain('refresh-2');
  });

  it('uses each rotated refresh token once: concurrent refreshes share one request', async () => {
    const { tokens, oauth } = setup();
    const results = await Promise.all([tokens.refresh(CHANNEL), tokens.refresh(CHANNEL)]);
    expect(results).toEqual(['access-2', 'access-2']);
    expect(oauth.refresh).toHaveBeenCalledTimes(1);

    // The next refresh sends the token the previous one stored.
    expect(await tokens.refresh(CHANNEL)).toBe('access-3');
    expect(oauth.refresh).toHaveBeenLastCalledWith('refresh-2');
  });

  it.each([400, 401])('turns a rejected refresh (%i) into ChatAuthError', async (status) => {
    const { tokens, oauth, store } = setup();
    oauth.refresh.mockRejectedValueOnce(new KickApiError('refresh', status));
    await expect(tokens.refresh(CHANNEL)).rejects.toBeInstanceOf(ChatAuthError);
    expect(store.save).not.toHaveBeenCalled();
  });

  it('keeps other failures (Kick down) as plain errors, so they are retried', async () => {
    const { tokens, oauth } = setup();
    oauth.refresh.mockRejectedValueOnce(new KickApiError('refresh', 500));
    const error = await tokens.refresh(CHANNEL).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KickApiError);
    expect(error).not.toBeInstanceOf(ChatAuthError);
  });

  it('needs a new login when the streamer has no tokens or they cannot be decrypted', async () => {
    const missing = setup();
    missing.clear();
    await expect(missing.tokens.accessToken(CHANNEL)).rejects.toThrow(
      new ChatAuthError('The streamer has no Kick tokens'),
    );

    const other = createTokenCipher(Buffer.alloc(32, 9).toString('base64'));
    const foreign = new KickTokens({
      store: {
        find: () =>
          Promise.resolve({
            accessToken: other.encrypt('a'),
            refreshToken: other.encrypt('r'),
            tokenExpiresAt: new Date(NOW + 3600_000),
          }),
        save: () => Promise.resolve(),
      },
      cipher,
      oauth: { refresh: vi.fn() },
      now: () => NOW,
    });
    await expect(foreign.accessToken(CHANNEL)).rejects.toBeInstanceOf(ChatAuthError);
  });
});
