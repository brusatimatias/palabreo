// "Entrar con Kick" end to end (§3, §8): the real app and test database, with Kick's HTTP APIs
// answered by a fake. OAuth 2.1 with PKCE: the verifier stays in the session cookie.
import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { buildApp } from '../../src/app';
import { createTokenCipher } from '../../src/auth/token-cipher';
import { loadEnv } from '../../src/config/env';
import { streamers } from '../../src/db/schema';
import { ORIGIN, TEST_TOKEN_KEY, cookieOf } from '../helpers/app';
import { describeWithDb } from '../helpers/db';
import {
  KICK_TOKEN_URL,
  KICK_USERS_URL,
  KICK_USER_BODY,
  fakeFetch,
  json,
  kickTokenBody,
} from '../helpers/fake-fetch';

const cipher = createTokenCipher(TEST_TOKEN_KEY);

describeWithDb('Kick login', (db) => {
  let app: FastifyInstance;
  let kick: ReturnType<typeof fakeFetch>;

  async function build(kickConfigured = true) {
    kick = fakeFetch({
      [KICK_TOKEN_URL]: json(kickTokenBody()),
      [KICK_USERS_URL]: json(KICK_USER_BODY),
    });
    app = await buildApp(
      loadEnv({
        NODE_ENV: 'test',
        SESSION_SECRET: 's'.repeat(40),
        PUBLIC_BASE_URL: ORIGIN,
        TOKEN_ENCRYPTION_KEY: TEST_TOKEN_KEY,
        TWITCH_CLIENT_ID: 'twitch-client',
        TWITCH_CLIENT_SECRET: 'twitch-secret',
        ...(kickConfigured
          ? { KICK_CLIENT_ID: 'kick-client', KICK_CLIENT_SECRET: 'kick-secret' }
          : {}),
      }),
      { db: db(), fetch: kick.fetch },
    );
    await app.ready();
  }
  beforeEach(() => build());
  afterEach(() => app.close());

  async function startLogin() {
    const response = await app.inject({ url: '/auth/kick/login' });
    expect(response.statusCode).toBe(302);
    const location = new URL(response.headers.location as string);
    return {
      state: location.searchParams.get('state') ?? '',
      challenge: location.searchParams.get('code_challenge') ?? '',
      cookie: cookieOf(response),
      location,
    };
  }

  const callback = (query: Record<string, string>, cookie?: string) =>
    app.inject({
      url: `/auth/kick/callback?${new URLSearchParams(query).toString()}`,
      headers: cookie ? { cookie } : {},
    });

  it('sends the browser to Kick with the callback, scopes, a fresh state and a PKCE challenge', async () => {
    const first = await startLogin();
    expect(first.location.origin + first.location.pathname).toBe(
      'https://id.kick.com/oauth/authorize',
    );
    expect(first.location.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/auth/kick/callback`);
    expect(first.location.searchParams.get('scope')).toBe('user:read events:subscribe');
    expect(first.location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(first.challenge).toMatch(/^[\w-]{43}$/);
    const second = await startLogin();
    expect(second.state).not.toBe(first.state);
    expect(second.challenge).not.toBe(first.challenge);
  });

  it('logs in: sends the verifier that matches the challenge and stores encrypted tokens', async () => {
    const { state, challenge, cookie } = await startLogin();
    const response = await callback({ code: 'the-code', state }, cookie);
    expect(response.headers.location).toBe('/dashboard');

    const verifier = String(kick.to(KICK_TOKEN_URL)[0]?.body?.code_verifier);
    expect(createHash('sha256').update(verifier).digest('base64url')).toBe(challenge);

    const me = await app.inject({ url: '/api/me', headers: { cookie: cookieOf(response) } });
    expect(me.json()).toMatchObject({
      platform: 'kick',
      login: 'kickstreamer',
      displayName: 'kickstreamer',
      avatarUrl: KICK_USER_BODY.data[0]?.profile_picture,
    });

    const [row] = await db().select().from(streamers);
    expect(row).toMatchObject({ platform: 'kick', platformUserId: '123456789' });
    expect(cipher.decrypt(row?.accessToken ?? '')).toBe('kick-access-1');
    expect(cipher.decrypt(row?.refreshToken ?? '')).toBe('kick-refresh-1');
    expect(kick.to(KICK_USERS_URL)[0]?.headers.authorization).toBe('Bearer kick-access-1');
  });

  it("a Twitch login's state and cookie don't satisfy a Kick callback", async () => {
    const twitch = await app.inject({ url: '/auth/twitch/login' });
    const state = new URL(twitch.headers.location as string).searchParams.get('state') ?? '';
    expect(state).not.toBe('');
    const response = await callback({ code: 'c', state }, cookieOf(twitch));
    expect(response.headers.location).toBe('/dashboard?login=failed');
    expect(kick.requests).toHaveLength(0);
  });

  it('drops a callback without the state this browser started, and states are single use', async () => {
    const { cookie } = await startLogin();
    expect((await callback({ code: 'c', state: 'x'.repeat(43) }, cookie)).headers.location).toBe(
      '/dashboard?login=failed',
    );
    const again = await startLogin();
    const ok = await callback({ code: 'c', state: again.state }, again.cookie);
    expect(ok.headers.location).toBe('/dashboard');
    const replay = await callback({ code: 'c', state: again.state }, cookieOf(ok));
    expect(replay.headers.location).toBe('/dashboard?login=failed');
    expect(kick.to(KICK_TOKEN_URL)).toHaveLength(1);
  });

  it('says the streamer cancelled on access_denied, and fails on other errors', async () => {
    let login = await startLogin();
    let response = await callback({ error: 'access_denied', state: login.state }, login.cookie);
    expect(response.headers.location).toBe('/dashboard?login=denied');
    login = await startLogin();
    response = await callback({ error: 'server_error', state: login.state }, login.cookie);
    expect(response.headers.location).toBe('/dashboard?login=failed');
    expect(kick.requests).toHaveLength(0);
  });

  it('fails without a session when a scope is missing or Kick errors', async () => {
    kick.on(KICK_TOKEN_URL, json(kickTokenBody('a', 'r', { scope: 'user:read' })));
    let login = await startLogin();
    let response = await callback({ code: 'c', state: login.state }, login.cookie);
    expect(response.headers.location).toBe('/dashboard?login=failed');
    expect(kick.to(KICK_USERS_URL)).toHaveLength(0);

    kick.on(KICK_TOKEN_URL, json({ error: 'invalid_grant' }, 400));
    login = await startLogin();
    response = await callback({ code: 'c', state: login.state }, login.cookie);
    expect(response.headers.location).toBe('/dashboard?login=failed');

    login = await startLogin();
    response = await callback({ state: login.state }, login.cookie);
    expect(response.headers.location).toBe('/dashboard?login=failed');

    expect(await db().select().from(streamers)).toHaveLength(0);
  });

  it('says Kick is unavailable when this server has no Kick app', async () => {
    await app.close();
    await build(false);
    const response = await app.inject({ url: '/auth/kick/login' });
    expect(response.headers.location).toBe('/dashboard?login=unavailable');
  });
});
