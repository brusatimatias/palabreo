import { describe, expect, it } from 'vitest';
import { KickApiError, createKickOAuth } from '../../src/auth/kick-oauth';
import {
  KICK_INTROSPECT_URL,
  KICK_TOKEN_URL,
  KICK_USERS_URL,
  KICK_USER_BODY,
  fakeFetch,
  json,
  kickTokenBody,
} from '../helpers/fake-fetch';

const CONFIG = {
  clientId: 'kick-client',
  clientSecret: 'kick-secret',
  redirectUri: 'http://localhost:5173/auth/kick/callback',
};
const NOW = Date.UTC(2026, 11, 17, 12);

function setup(routes: Parameters<typeof fakeFetch>[0] = {}) {
  const kick = fakeFetch(routes);
  return { kick, oauth: createKickOAuth(CONFIG, { fetch: kick.fetch, now: () => NOW }) };
}

describe('Kick OAuth client', () => {
  it('sends the browser to Kick with the client, callback, scopes, state and S256 challenge', () => {
    const url = new URL(
      setup().oauth.authorizeUrl({ state: 'state-123', codeChallenge: 'challenge-abc' }),
    );
    expect(url.origin + url.pathname).toBe('https://id.kick.com/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'kick-client',
      response_type: 'code',
      redirect_uri: CONFIG.redirectUri,
      state: 'state-123',
      scope: 'user:read events:subscribe',
      code_challenge: 'challenge-abc',
      code_challenge_method: 'S256',
    });
  });

  it('exchanges the code with the PKCE verifier for tokens that expire from now', async () => {
    const { kick, oauth } = setup({ [KICK_TOKEN_URL]: json(kickTokenBody('a', 'r')) });
    expect(await oauth.exchangeCode('the-code', 'the-verifier')).toEqual({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: new Date(NOW + 7200_000),
      scopes: ['user:read', 'events:subscribe'],
    });
    expect(kick.requests[0]?.body).toEqual({
      grant_type: 'authorization_code',
      client_id: 'kick-client',
      client_secret: 'kick-secret',
      redirect_uri: CONFIG.redirectUri,
      code_verifier: 'the-verifier',
      code: 'the-code',
    });
  });

  it('accepts scopes as an array too', async () => {
    const body = { ...kickTokenBody(), scope: ['user:read', 'events:subscribe'] };
    const { oauth } = setup({ [KICK_TOKEN_URL]: json(body) });
    expect((await oauth.exchangeCode('c', 'v')).scopes).toEqual(['user:read', 'events:subscribe']);
  });

  it('refreshes with the refresh token and returns the rotated pair', async () => {
    const { kick, oauth } = setup({ [KICK_TOKEN_URL]: json(kickTokenBody('a2', 'r2')) });
    const tokens = await oauth.refresh('r1');
    expect(tokens).toMatchObject({ accessToken: 'a2', refreshToken: 'r2' });
    expect(kick.requests[0]?.body).toEqual({
      grant_type: 'refresh_token',
      refresh_token: 'r1',
      client_id: 'kick-client',
      client_secret: 'kick-secret',
    });
  });

  it('throws KickApiError with only the status; 400 and 401 mean logging in again', async () => {
    const { oauth } = setup({ [KICK_TOKEN_URL]: json({ error: 'invalid_grant' }, 400) });
    const error = await oauth.refresh('secret-refresh').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KickApiError);
    expect((error as KickApiError).isUnauthorized).toBe(true);
    expect((error as Error).message).not.toContain('secret-refresh');
    expect(new KickApiError('refresh', 401).isUnauthorized).toBe(true);
    expect(new KickApiError('refresh', 500).isUnauthorized).toBe(false);
  });

  it('identifies the user with the bearer token', async () => {
    const { kick, oauth } = setup({ [KICK_USERS_URL]: json(KICK_USER_BODY) });
    expect(await oauth.getUser('tok')).toEqual({
      id: '123456789',
      name: 'kickstreamer',
      avatarUrl: KICK_USER_BODY.data[0]?.profile_picture,
    });
    expect(kick.requests[0]?.headers.authorization).toBe('Bearer tok');
  });

  it('has no avatar when the profile picture is empty, and fails on an empty user list', async () => {
    const empty = { data: [{ ...KICK_USER_BODY.data[0], profile_picture: '' }] };
    expect((await setup({ [KICK_USERS_URL]: json(empty) }).oauth.getUser('t')).avatarUrl).toBe(
      null,
    );
    await expect(
      setup({ [KICK_USERS_URL]: json({ data: [] }) }).oauth.getUser('t'),
    ).rejects.toThrow();
  });

  it('introspects: scopes and expiry when active, null when inactive or rejected', async () => {
    const exp = Math.floor(NOW / 1000) + 600;
    const active = {
      data: { active: true, client_id: 'kick-client', scope: 'user:read events:subscribe', exp },
    };
    expect(await setup({ [KICK_INTROSPECT_URL]: json(active) }).oauth.introspect('t')).toEqual({
      scopes: ['user:read', 'events:subscribe'],
      expiresAt: new Date(exp * 1000),
    });
    const inactive = { data: { active: false } };
    expect(await setup({ [KICK_INTROSPECT_URL]: json(inactive) }).oauth.introspect('t')).toBe(null);
    expect(await setup({ [KICK_INTROSPECT_URL]: json({}, 401) }).oauth.introspect('t')).toBe(null);
  });

  it('asks for an app token with the client credentials (no refresh token)', async () => {
    const { kick, oauth } = setup({
      [KICK_TOKEN_URL]: json({ access_token: 'app-1', token_type: 'Bearer', expires_in: 3600 }),
    });
    expect(await oauth.appAccessToken()).toEqual({
      accessToken: 'app-1',
      expiresAt: new Date(NOW + 3600 * 1000),
    });
    expect(kick.requests[0]?.body).toEqual({
      grant_type: 'client_credentials',
      client_id: 'kick-client',
      client_secret: 'kick-secret',
    });

    kick.on(KICK_TOKEN_URL, json({ access_token: 'app-2' }));
    expect(await oauth.appAccessToken()).toEqual({ accessToken: 'app-2', expiresAt: null });
    kick.on(KICK_TOKEN_URL, json({ error: 'Invalid request' }, 400));
    await expect(oauth.appAccessToken()).rejects.toBeInstanceOf(KickApiError);
  });
});
