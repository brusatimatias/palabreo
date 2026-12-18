// App-level safety: request logs without query strings (OAuth codes), and development
// tools that fail closed (§8).
import type { FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildApp, devToolsEnabled, serializeRequest } from '../src/app';
import { loadEnv } from '../src/config/env';
import { describeWithDb } from './helpers/db';
import { ORIGIN, TEST_TOKEN_KEY } from './helpers/app';

describe('serializeRequest', () => {
  it('logs the path without the query string', () => {
    const url = '/auth/twitch/callback?code=secret-code&state=s';
    const logged = serializeRequest({ method: 'GET', url, ip: '10.0.0.1' } as FastifyRequest);
    expect(logged).toEqual({
      method: 'GET',
      url: '/auth/twitch/callback',
      remoteAddress: '10.0.0.1',
    });
    expect(JSON.stringify(logged)).not.toContain('secret-code');
  });
});

describe('devToolsEnabled', () => {
  const env = (vars: Record<string, string>) =>
    loadEnv({
      NODE_ENV: 'test',
      ...vars,
      DATABASE_URL: 'postgres://db',
      SESSION_SECRET: 's'.repeat(32),
      TOKEN_ENCRYPTION_KEY: TEST_TOKEN_KEY,
    });

  it('is on only in development or test, on localhost', () => {
    expect(devToolsEnabled(env({ NODE_ENV: 'development' }))).toBe(true);
    expect(devToolsEnabled(env({ PUBLIC_BASE_URL: 'http://127.0.0.1:3000' }))).toBe(true);
    expect(devToolsEnabled(env({ NODE_ENV: 'production', PUBLIC_BASE_URL: ORIGIN }))).toBe(false);
    // NODE_ENV forgotten on a deployed box: the public URL still keeps them off.
    expect(
      devToolsEnabled(
        env({ NODE_ENV: 'development', PUBLIC_BASE_URL: 'https://palabreo-app.onrender.com' }),
      ),
    ).toBe(false);
  });
});

describeWithDb('development routes in production', (db) => {
  it('does not register the dev login or the chat simulator', async () => {
    const app = await buildApp(
      loadEnv({
        NODE_ENV: 'production',
        LOG_LEVEL: 'fatal',
        DATABASE_URL: 'unused',
        SESSION_SECRET: 's'.repeat(40),
        TOKEN_ENCRYPTION_KEY: TEST_TOKEN_KEY,
        PUBLIC_BASE_URL: 'https://palabreo-app.onrender.com',
      }),
      { db: db() },
    );
    const origin = 'https://palabreo-app.onrender.com';
    expect(
      (await app.inject({ method: 'POST', url: '/auth/dev/login', headers: { origin } }))
        .statusCode,
    ).toBe(404);
    expect(
      (await app.inject({ method: 'POST', url: '/api/dev/chat', headers: { origin } })).statusCode,
    ).toBe(404);
    await app.close();
  });
});
