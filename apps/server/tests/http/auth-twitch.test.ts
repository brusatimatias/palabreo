// "Entrar con Twitch" end to end (§3, §8): the real app and test database, with Twitch's HTTP
// APIs answered by a fake.
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { buildApp } from '../../src/app';
import { createTokenCipher } from '../../src/auth/token-cipher';
import { loadEnv } from '../../src/config/env';
import { streamers } from '../../src/db/schema';
import { ORIGIN, TEST_TOKEN_KEY } from '../helpers/app';
import { describeWithDb } from '../helpers/db';
import { TOKEN_URL, USERS_URL, USER_BODY, fakeFetch, json, tokenBody } from '../helpers/fake-fetch';

const cipher = createTokenCipher(TEST_TOKEN_KEY);

/** The Cookie header that carries the response's session cookie. */
function cookieOf(response: LightMyRequestResponse): string {
  const cookie = response.cookies[0];
  if (!cookie) throw new Error('No cookie set');
  return `${cookie.name}=${encodeURIComponent(cookie.value)}`;
}

describeWithDb('Twitch login', (db) => {
  let app: FastifyInstance;
  let twitch: ReturnType<typeof fakeFetch>;

  async function build(twitchConfigured = true) {
    twitch = fakeFetch({ [TOKEN_URL]: json(tokenBody()), [USERS_URL]: json(USER_BODY) });
    app = await buildApp(
      loadEnv({
        NODE_ENV: 'test',
        SESSION_SECRET: 's'.repeat(40),
        PUBLIC_BASE_URL: ORIGIN,
        TOKEN_ENCRYPTION_KEY: TEST_TOKEN_KEY,
        ...(twitchConfigured
          ? { TWITCH_CLIENT_ID: 'client-id', TWITCH_CLIENT_SECRET: 'client-secret' }
          : {}),
      }),
      { db: db(), fetch: twitch.fetch },
    );
    await app.ready();
  }
  beforeEach(() => build());
  afterEach(() => app.close());

  /** Starts a login: the state Twitch would send back, and the cookie that holds it. */
  async function startLogin() {
    const response = await app.inject({ url: '/auth/twitch/login' });
    expect(response.statusCode).toBe(302);
    const location = new URL(response.headers.location as string);
    return {
      state: location.searchParams.get('state') ?? '',
      cookie: cookieOf(response),
      location,
    };
  }

  const callback = (query: Record<string, string>, cookie?: string) =>
    app.inject({
      url: `/auth/twitch/callback?${new URLSearchParams(query).toString()}`,
      headers: cookie ? { cookie } : {},
    });

  it('sends the browser to Twitch with the callback URL and a fresh state', async () => {
    const first = await startLogin();
    expect(first.location.origin).toBe('https://id.twitch.tv');
    expect(first.location.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/auth/twitch/callback`);
    expect(first.location.searchParams.get('scope')).toBe('user:read:chat');
    expect(first.state).toMatch(/^[\w-]{43}$/);
    expect((await startLogin()).state).not.toBe(first.state);
  });

  it('logs in: stores the streamer with encrypted tokens and opens the session', async () => {
    const { state, cookie } = await startLogin();
    const response = await callback({ code: 'the-code', state }, cookie);
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/dashboard');

    const me = await app.inject({ url: '/api/me', headers: { cookie: cookieOf(response) } });
    expect(me.json()).toMatchObject({
      platform: 'twitch',
      login: 'twitchdev',
      displayName: 'TwitchDev',
      avatarUrl: USER_BODY.data[0]?.profile_image_url,
    });

    const [row] = await db().select().from(streamers);
    expect(row).toMatchObject({ platform: 'twitch', platformUserId: '141981764' });
    expect(row?.accessToken).not.toContain('access-1');
    expect(cipher.decrypt(row?.accessToken ?? '')).toBe('access-1');
    expect(cipher.decrypt(row?.refreshToken ?? '')).toBe('refresh-1');
    expect(row?.tokenExpiresAt?.getTime()).toBeGreaterThan(Date.now());
    expect(twitch.to(USERS_URL)[0]?.headers.authorization).toBe('Bearer access-1');
  });

  it('keeps the channel id and overlay token on the next login, with the new tokens', async () => {
    const first = await startLogin();
    await callback({ code: 'one', state: first.state }, first.cookie);
    const [before] = await db().select().from(streamers);

    twitch.on(TOKEN_URL, json(tokenBody('access-2', 'refresh-2')));
    twitch.on(USERS_URL, json({ data: [{ ...USER_BODY.data[0], display_name: 'TwitchDevNew' }] }));
    const second = await startLogin();
    await callback({ code: 'two', state: second.state }, second.cookie);

    const rows = await db().select().from(streamers);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: before?.id,
      overlayToken: before?.overlayToken,
      displayName: 'TwitchDevNew',
    });
    expect(cipher.decrypt(rows[0]?.accessToken ?? '')).toBe('access-2');
  });

  it('drops a callback without the state this browser started, before calling Twitch', async () => {
    const { state, cookie } = await startLogin();
    // Another browser (no cookie), a forged state, and a state already used.
    expect((await callback({ code: 'c', state })).headers.location).toBe('/dashboard?login=failed');
    expect((await callback({ code: 'c', state: 'x'.repeat(43) }, cookie)).headers.location).toBe(
      '/dashboard?login=failed',
    );
    expect(twitch.requests).toHaveLength(0);

    // Single use: the callback clears the state from the cookie it answers with.
    const again = await startLogin();
    const failed = await callback({ error: 'access_denied', state: again.state }, again.cookie);
    expect(failed.headers.location).toBe('/dashboard?login=denied');
    const replay = await callback({ code: 'c', state: again.state }, cookieOf(failed));
    expect(replay.headers.location).toBe('/dashboard?login=failed');
    expect(twitch.requests).toHaveLength(0);
  });

  it('says the streamer cancelled when Twitch answers access_denied', async () => {
    const { state, cookie } = await startLogin();
    const response = await callback(
      { error: 'access_denied', error_description: 'The user denied you access', state },
      cookie,
    );
    expect(response.headers.location).toBe('/dashboard?login=denied');
    expect(twitch.requests).toHaveLength(0);
  });

  it('fails without a session when the scope is missing or Twitch errors', async () => {
    twitch.on(TOKEN_URL, json(tokenBody('a', 'r', { scope: [] })));
    let login = await startLogin();
    let response = await callback({ code: 'c', state: login.state }, login.cookie);
    expect(response.headers.location).toBe('/dashboard?login=failed');
    expect(twitch.to(USERS_URL)).toHaveLength(0);

    twitch.on(TOKEN_URL, json({ status: 400, message: 'Invalid authorization code' }, 400));
    login = await startLogin();
    response = await callback({ code: 'c', state: login.state }, login.cookie);
    expect(response.headers.location).toBe('/dashboard?login=failed');

    login = await startLogin();
    response = await callback({ state: login.state }, login.cookie);
    expect(response.headers.location).toBe('/dashboard?login=failed');

    expect(await db().select().from(streamers)).toHaveLength(0);
  });

  it('says Twitch is unavailable when this server has no Twitch app', async () => {
    await app.close();
    await build(false);
    const response = await app.inject({ url: '/auth/twitch/login' });
    expect(response.headers.location).toBe('/dashboard?login=unavailable');
  });

  it('rate limits the login routes by IP, together, but not /health', async () => {
    for (let i = 0; i < 20; i++) await app.inject({ url: '/auth/twitch/login' });
    const limited = await callback({ code: 'c', state: 's' });
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ error: 'RATE_LIMITED' });
    expect(limited.headers['retry-after']).toBeDefined();
    expect((await app.inject({ url: '/health' })).statusCode).toBe(200);
  });
});
