import { describe, expect, it, vi } from 'vitest';
import { createKickAppTokenProvider } from '../../../src/adapters/kick/app-token';

const HOUR = 60 * 60_000;

function setup(expiresInMs: number | null = HOUR) {
  let now = 0;
  let issued = 0;
  const oauth = {
    appAccessToken: vi.fn(() => {
      issued += 1;
      return Promise.resolve({
        accessToken: `app-${issued}`,
        expiresAt: expiresInMs === null ? null : new Date(now + expiresInMs),
      });
    }),
  };
  const provider = createKickAppTokenProvider(oauth, () => now);
  return { provider, oauth, setNow: (to: number) => (now = to) };
}

describe('Kick app token provider', () => {
  it('asks once, shares the request, and reuses the token until shortly before it expires', async () => {
    const { provider, oauth, setNow } = setup();
    expect(await Promise.all([provider.get(), provider.get()])).toEqual(['app-1', 'app-1']);
    expect(oauth.appAccessToken).toHaveBeenCalledOnce();

    setNow(HOUR - 60_001);
    expect(await provider.get()).toBe('app-1');
    setNow(HOUR - 60_000);
    expect(await provider.get()).toBe('app-2');
  });

  it('asks again after invalidate, or after an hour when Kick gives no expiry', async () => {
    const { provider, setNow } = setup(null);
    expect(await provider.get()).toBe('app-1');
    provider.invalidate();
    expect(await provider.get()).toBe('app-2');
    setNow(HOUR);
    expect(await provider.get()).toBe('app-3');
  });

  it('asks again after a failed request', async () => {
    const { provider, oauth } = setup();
    oauth.appAccessToken.mockRejectedValueOnce(new Error('kick down'));
    await expect(provider.get()).rejects.toThrow('kick down');
    expect(await provider.get()).toBe('app-1');
  });
});
