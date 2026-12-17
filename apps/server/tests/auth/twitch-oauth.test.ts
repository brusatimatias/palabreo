import { describe, expect, it } from 'vitest';
import { createHelix } from '../../src/adapters/twitch/helix';
import { TwitchApiError, createTwitchOAuth } from '../../src/auth/twitch-oauth';
import {
  SUBSCRIPTIONS_URL,
  TOKEN_URL,
  USERS_URL,
  USER_BODY,
  VALIDATE_BODY,
  VALIDATE_URL,
  fakeFetch,
  json,
  tokenBody,
} from '../helpers/fake-fetch';

const CONFIG = {
  clientId: 'client-id',
  clientSecret: 'client-secret',
  redirectUri: 'http://localhost:5173/auth/twitch/callback',
};
const NOW = Date.UTC(2026, 11, 17, 12);

function setup(routes: Parameters<typeof fakeFetch>[0] = {}) {
  const twitch = fakeFetch(routes);
  return { twitch, oauth: createTwitchOAuth(CONFIG, { fetch: twitch.fetch, now: () => NOW }) };
}

describe('Twitch OAuth client', () => {
  it('sends the browser to Twitch with the client, callback, only user:read:chat and the state', () => {
    const url = new URL(setup().oauth.authorizeUrl('state-123'));
    expect(url.origin + url.pathname).toBe('https://id.twitch.tv/oauth2/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'client-id',
      redirect_uri: CONFIG.redirectUri,
      response_type: 'code',
      scope: 'user:read:chat',
      state: 'state-123',
    });
  });

  it('exchanges the code for tokens that expire from now', async () => {
    const { twitch, oauth } = setup({ [TOKEN_URL]: json(tokenBody('a', 'r', { expiresIn: 60 })) });
    expect(await oauth.exchangeCode('the-code')).toEqual({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: new Date(NOW + 60_000),
      scopes: ['user:read:chat'],
    });
    expect(twitch.requests[0]?.body).toEqual({
      client_id: 'client-id',
      client_secret: 'client-secret',
      code: 'the-code',
      grant_type: 'authorization_code',
      redirect_uri: CONFIG.redirectUri,
    });
  });

  it('refreshes with the refresh token and returns the rotated one', async () => {
    const { twitch, oauth } = setup({ [TOKEN_URL]: json(tokenBody('a2', 'r2')) });
    const tokens = await oauth.refresh('r1');
    expect(tokens).toMatchObject({ accessToken: 'a2', refreshToken: 'r2' });
    expect(twitch.requests[0]?.body).toMatchObject({
      grant_type: 'refresh_token',
      refresh_token: 'r1',
    });
  });

  it('fails with the status, never the token, when Twitch refuses', async () => {
    const { oauth } = setup({
      [TOKEN_URL]: json({ status: 400, message: 'Invalid refresh token' }, 400),
    });
    const error = await oauth.refresh('secret-refresh').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TwitchApiError);
    expect(error).toMatchObject({ endpoint: 'refresh', status: 400, isUnauthorized: true });
    expect(String((error as Error).message)).not.toContain('secret-refresh');
  });

  it('rejects a token response without the fields it needs', async () => {
    const { oauth } = setup({ [TOKEN_URL]: json({ access_token: 'a' }) });
    await expect(oauth.exchangeCode('code')).rejects.toThrow();
  });

  it('validates a token, and answers null once Twitch says it is no longer valid', async () => {
    const { twitch, oauth } = setup({ [VALIDATE_URL]: json(VALIDATE_BODY) });
    expect(await oauth.validate('a1')).toEqual({
      userId: '141981764',
      scopes: ['user:read:chat'],
      expiresIn: 5520838,
    });
    expect(twitch.requests[0]?.headers.authorization).toBe('OAuth a1');

    twitch.on(VALIDATE_URL, json({ status: 401, message: 'invalid access token' }, 401));
    expect(await oauth.validate('a1')).toBeNull();

    twitch.on(VALIDATE_URL, json({}, 503));
    await expect(oauth.validate('a1')).rejects.toMatchObject({
      status: 503,
      isUnauthorized: false,
    });
  });

  it('identifies the token user, without an avatar when Twitch has none', async () => {
    const { twitch, oauth } = setup({ [USERS_URL]: json(USER_BODY) });
    expect(await oauth.getUser('a1')).toEqual({
      id: '141981764',
      login: 'twitchdev',
      displayName: 'TwitchDev',
      avatarUrl: 'https://static-cdn.jtvnw.net/jtv_user_pictures/twitchdev-profile.png',
    });
    expect(twitch.requests[0]?.headers).toMatchObject({
      authorization: 'Bearer a1',
      'client-id': 'client-id',
    });

    twitch.on(USERS_URL, json({ data: [{ ...USER_BODY.data[0], profile_image_url: '' }] }));
    expect((await oauth.getUser('a1')).avatarUrl).toBeNull();

    twitch.on(USERS_URL, json({ data: [] }));
    await expect(oauth.getUser('a1')).rejects.toThrow();
  });
});

describe('Helix EventSub subscriptions', () => {
  const REQUEST = { sessionId: 'session-1', broadcasterId: '141981764' };

  it('subscribes the session to the broadcaster chat as the broadcaster', async () => {
    const twitch = fakeFetch({ [SUBSCRIPTIONS_URL]: json({ data: [] }, 202) });
    await createHelix('client-id', twitch.fetch).subscribeToChat('a1', REQUEST);
    const [request] = twitch.requests;
    expect(request?.headers).toMatchObject({
      authorization: 'Bearer a1',
      'client-id': 'client-id',
    });
    expect(request?.body).toEqual({
      type: 'channel.chat.message',
      version: '1',
      condition: { broadcaster_user_id: '141981764', user_id: '141981764' },
      transport: { method: 'websocket', session_id: 'session-1' },
    });
  });

  it('counts an existing subscription (409) as done and fails with the status otherwise', async () => {
    const twitch = fakeFetch({ [SUBSCRIPTIONS_URL]: json({}, 409) });
    const helix = createHelix('client-id', twitch.fetch);
    await expect(helix.subscribeToChat('a1', REQUEST)).resolves.toBeUndefined();

    twitch.on(SUBSCRIPTIONS_URL, json({}, 401));
    await expect(helix.subscribeToChat('a1', REQUEST)).rejects.toMatchObject({ status: 401 });
  });
});
