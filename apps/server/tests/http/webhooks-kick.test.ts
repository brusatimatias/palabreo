// POST /webhooks/kick (§5.6, §8): the route on its own with a fake Kick key, then the whole app
// end to end: Kick login, dashboard opens (chat subscription), a signed chat message plays.
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createKickSignatureVerifier,
  type KickChatMessageEvent,
} from '../../src/adapters/kick/webhook';
import { buildApp } from '../../src/app';
import { loadEnv } from '../../src/config/env';
import {
  MAX_EVENT_AGE_MS,
  WEBHOOK_BODY_LIMIT_BYTES,
  kickWebhookRoutes,
} from '../../src/routes/webhooks-kick';
import {
  ORIGIN,
  TEST_TOKEN_KEY,
  cookieOf,
  insertPlayableBoards,
  listen,
  send,
} from '../helpers/app';
import { describeWithDb } from '../helpers/db';
import {
  KICK_PUBLIC_KEY_URL,
  KICK_SUBSCRIPTIONS,
  KICK_TOKEN_URL,
  KICK_USERS_URL,
  KICK_USER_BODY,
  fakeFetch,
  json,
  kickTokenBody,
} from '../helpers/fake-fetch';
import { chatPayload, publicKeyBody, rsaKeyPair, signedWebhook } from '../helpers/kick-webhook';

const kickKey = rsaKeyPair();
const attackerKey = rsaKeyPair();

describe('POST /webhooks/kick', () => {
  let app: FastifyInstance;
  let kick: ReturnType<typeof fakeFetch>;
  let events: KickChatMessageEvent[];
  let onChatMessage: ReturnType<typeof vi.fn<(event: KickChatMessageEvent) => void>>;

  beforeEach(async () => {
    kick = fakeFetch({ [KICK_PUBLIC_KEY_URL]: json(publicKeyBody(kickKey)) });
    events = [];
    onChatMessage = vi.fn((event: KickChatMessageEvent) => {
      events.push(event);
    });
    app = Fastify();
    await app.register(kickWebhookRoutes, {
      verifier: createKickSignatureVerifier({ fetch: kick.fetch }),
      onChatMessage,
    });
    // A sibling route: the raw-body parser must not leak out of the webhook plugin.
    app.post('/echo', (request) => request.body);
    await app.ready();
  });
  afterEach(() => app.close());

  const post = (request: { payload: string; headers: Record<string, string> }) =>
    app.inject({ method: 'POST', url: '/webhooks/kick', ...request });

  it('accepts a signed chat message and hands on the parsed event', async () => {
    const response = await post(signedWebhook(kickKey));
    expect(response.statusCode).toBe(204);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ sender: { user_id: 987654321 }, content: 'camino' });
  });

  it('rejects forgeries with 401 and hands on nothing', async () => {
    const good = signedWebhook(kickKey);
    const cases = [
      signedWebhook(attackerKey),
      { ...good, payload: good.payload.replace('camino', 'camión') },
      { ...good, headers: { ...good.headers, 'kick-event-message-id': 'other-id' } },
      {
        ...good,
        headers: {
          ...good.headers,
          'kick-event-message-timestamp': new Date(Date.now() + 1).toISOString(),
        },
      },
      { ...good, headers: { ...good.headers, 'kick-event-signature': '' } },
    ];
    for (const request of cases) expect((await post(request)).statusCode).toBe(401);
    for (const header of [
      'kick-event-message-id',
      'kick-event-message-timestamp',
      'kick-event-signature',
    ]) {
      const headers = { ...good.headers };
      delete headers[header];
      expect((await post({ ...good, headers })).statusCode).toBe(401);
    }
    expect((await post({ ...good, payload: '' })).statusCode).toBe(401);
    expect(events).toHaveLength(0);
  });

  it('verifies any content type over the exact bytes', async () => {
    const request = signedWebhook(kickKey);
    const response = await post({
      ...request,
      headers: { ...request.headers, 'content-type': 'text/plain' },
    });
    expect(response.statusCode).toBe(204);
    expect(events).toHaveLength(1);
  });

  it('drops redeliveries of the same message id', async () => {
    const request = signedWebhook(kickKey);
    expect((await post(request)).statusCode).toBe(204);
    expect((await post(request)).statusCode).toBe(204);
    expect(events).toHaveLength(1);
  });

  it('does not let a forgery burn a real message id', async () => {
    const real = signedWebhook(kickKey, { messageId: 'id-1' });
    const forged = signedWebhook(attackerKey, { messageId: 'id-1' });
    expect((await post(forged)).statusCode).toBe(401);
    expect((await post(real)).statusCode).toBe(204);
    expect(events).toHaveLength(1);
  });

  it('acknowledges but drops stale or far-future events', async () => {
    const old = new Date(Date.now() - MAX_EVENT_AGE_MS - 1000).toISOString();
    const future = new Date(Date.now() + 5 * 60_000).toISOString();
    expect((await post(signedWebhook(kickKey, { timestamp: old }))).statusCode).toBe(204);
    expect((await post(signedWebhook(kickKey, { timestamp: future }))).statusCode).toBe(204);
    expect((await post(signedWebhook(kickKey, { timestamp: 'yesterday' }))).statusCode).toBe(204);
    expect(events).toHaveLength(0);
  });

  it('acknowledges but ignores other event types, versions and malformed payloads', async () => {
    expect((await post(signedWebhook(kickKey, { type: 'channel.followed' }))).statusCode).toBe(204);
    expect((await post(signedWebhook(kickKey, { version: '2' }))).statusCode).toBe(204);
    expect((await post(signedWebhook(kickKey, { body: '{"nope":' }))).statusCode).toBe(204);
    expect((await post(signedWebhook(kickKey, { body: '{"message_id":"x"}' }))).statusCode).toBe(
      204,
    );
    expect(events).toHaveLength(0);
  });

  it('answers 503 while the key is unavailable, so Kick retries', async () => {
    kick.on(KICK_PUBLIC_KEY_URL, json({}, 500));
    expect((await post(signedWebhook(kickKey))).statusCode).toBe(503);
    expect(events).toHaveLength(0);
  });

  it('acknowledges even when handing on fails, without asking for a retry', async () => {
    onChatMessage.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    expect((await post(signedWebhook(kickKey))).statusCode).toBe(204);
  });

  it('refuses bodies over the limit', async () => {
    const body = JSON.stringify(chatPayload({ content: 'a'.repeat(WEBHOOK_BODY_LIMIT_BYTES) }));
    expect((await post(signedWebhook(kickKey, { body }))).statusCode).toBe(413);
  });

  it('leaves the JSON parser of other routes alone', async () => {
    const response = await app.inject({ method: 'POST', url: '/echo', payload: { a: 1 } });
    expect(response.json()).toEqual({ a: 1 });
  });
});

describeWithDb('Kick chat end to end', (db) => {
  let app: FastifyInstance;
  let kick: ReturnType<typeof fakeFetch>;

  async function build(kickConfigured = true) {
    kick = fakeFetch({
      [KICK_TOKEN_URL]: json(kickTokenBody()),
      [KICK_USERS_URL]: json(KICK_USER_BODY),
      [KICK_PUBLIC_KEY_URL]: json(publicKeyBody(kickKey)),
      [`GET ${KICK_SUBSCRIPTIONS}`]: json({ data: [], message: 'OK' }),
      [`POST ${KICK_SUBSCRIPTIONS}`]: json({
        data: [{ name: 'chat.message.sent', version: 1, subscription_id: '01JHSUB' }],
        message: 'OK',
      }),
    });
    app = await buildApp(
      loadEnv({
        NODE_ENV: 'test',
        SESSION_SECRET: 's'.repeat(40),
        PUBLIC_BASE_URL: ORIGIN,
        TOKEN_ENCRYPTION_KEY: TEST_TOKEN_KEY,
        ...(kickConfigured
          ? { KICK_CLIENT_ID: 'kick-client', KICK_CLIENT_SECRET: 'kick-secret' }
          : {}),
      }),
      { db: db(), fetch: kick.fetch },
    );
    await app.ready();
  }
  afterEach(() => app.close());

  async function kickLogin(): Promise<string> {
    const login = await app.inject({ url: '/auth/kick/login' });
    const state = new URL(login.headers.location as string).searchParams.get('state') ?? '';
    const callback = await app.inject({
      url: `/auth/kick/callback?code=c&state=${state}`,
      headers: { cookie: cookieOf(login) },
    });
    return cookieOf(callback);
  }

  const chat = (username: string, content: string, broadcasterId = 123456789) =>
    app.inject({
      method: 'POST',
      url: '/webhooks/kick',
      ...signedWebhook(kickKey, {
        body: JSON.stringify(
          chatPayload({ broadcasterId, username, senderId: username.length, content }),
        ),
      }),
    });

  it("plays: the dashboard subscribes the streamer's chat and signed messages count", async () => {
    await build();
    await insertPlayableBoards(db());
    const cookie = await kickLogin();
    const socket = await app.injectWS('/ws/dashboard', { headers: { cookie, origin: ORIGIN } });
    const dashboard = listen(socket);
    await dashboard.next('state.snapshot');
    await vi.waitFor(() => expect(kick.to(`POST ${KICK_SUBSCRIPTIONS}`)).toHaveLength(1));
    expect(kick.to(`POST ${KICK_SUBSCRIPTIONS}`)[0]?.headers.authorization).toBe(
      'Bearer kick-access-1',
    );

    send(socket, { type: 'game.start', from: 'new' });
    await dashboard.next('round.started');

    // Another broadcaster's chat (a valid Kick signature, but not a channel of ours) is ignored.
    expect((await chat('intruso', 'camión', 1)).statusCode).toBe(204);
    // No Origin header: webhooks are server to server, verified by signature instead.
    expect((await chat('ana', 'camión [emote:37226:KEKW]')).statusCode).toBe(204);
    const found = await dashboard.next('word.found');
    expect(found).toMatchObject({ word: 'camión', player: { username: 'ana' } });
    expect(dashboard.types().filter((type) => type === 'word.found')).toHaveLength(1);
    socket.terminate();
  });

  it('has no webhook route when this server has no Kick app', async () => {
    await build(false);
    const response = await app.inject({ method: 'POST', url: '/webhooks/kick', payload: {} });
    expect(response.statusCode).toBe(404);
    expect(typeof response.json<{ error: unknown }>().error).toBe('string');
  });
});
