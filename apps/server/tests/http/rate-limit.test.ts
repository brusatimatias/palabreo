// IP rate limiting (§8): which address counts as the client's. The login redirect needs no
// database, so a stand-in client is enough here.
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app';
import { loadEnv } from '../../src/config/env';
import type { Database } from '../../src/db/client';
import { AUTH_RATE_LIMIT } from '../../src/http/rate-limit';
import { ORIGIN, TEST_TOKEN_KEY } from '../helpers/app';

let app: FastifyInstance;
afterEach(() => app.close());

async function build(trustProxyHops: number) {
  app = await buildApp(
    loadEnv({
      NODE_ENV: 'test',
      SESSION_SECRET: 's'.repeat(40),
      PUBLIC_BASE_URL: ORIGIN,
      TOKEN_ENCRYPTION_KEY: TEST_TOKEN_KEY,
      TRUST_PROXY_HOPS: String(trustProxyHops),
    }),
    { db: {} as Database },
  );
}

/** Logs in from behind the given X-Forwarded-For; the status code. */
const login = async (forwardedFor?: string) =>
  (
    await app.inject({
      url: '/auth/twitch/login',
      headers: forwardedFor ? { 'x-forwarded-for': forwardedFor } : {},
    })
  ).statusCode;

async function exhaust(forwardedFor: (i: number) => string | undefined) {
  for (let i = 0; i < AUTH_RATE_LIMIT.max; i++) expect(await login(forwardedFor(i))).toBe(302);
}

describe('client IP for rate limiting', () => {
  it('ignores X-Forwarded-For when no proxy is trusted: it can not buy a new budget', async () => {
    await build(0);
    await exhaust((i) => `203.0.113.${i}`);
    expect(await login('198.51.100.7')).toBe(429);
  });

  it('trusts only the entry the proxy added: spoofed ones in front change nothing', async () => {
    await build(1);
    // The client sends a made-up first entry each time; the proxy appends the real address.
    await exhaust((i) => `203.0.113.${i}, 198.51.100.7`);
    expect(await login('10.0.0.1, 198.51.100.7')).toBe(429);
    // Another real client has its own budget.
    expect(await login('198.51.100.8')).toBe(302);
  });

  it('keeps the auth and WebSocket budgets apart', async () => {
    await build(0);
    await exhaust(() => undefined);
    expect(await login()).toBe(429);
    // The upgrade budget is untouched: the overlay endpoint answers instead of 429.
    const upgrade = await app.inject({ url: '/ws/overlay?token=bad' });
    expect(upgrade.statusCode).not.toBe(429);
  });
});
