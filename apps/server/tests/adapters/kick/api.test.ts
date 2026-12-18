import { describe, expect, it } from 'vitest';
import { KickSubscriptionError, createKickApi } from '../../../src/adapters/kick/api';
import { KickApiError } from '../../../src/auth/kick-oauth';
import { KICK_SUBSCRIPTIONS, fakeFetch, json } from '../../helpers/fake-fetch';

const LIST = `GET ${KICK_SUBSCRIPTIONS}`;
const CREATE = `POST ${KICK_SUBSCRIPTIONS}`;
const DELETE = `DELETE ${KICK_SUBSCRIPTIONS}`;

function subscription(overrides: Record<string, unknown> = {}) {
  return {
    id: '01JHSUB',
    app_id: '01JHAPP',
    broadcaster_user_id: 123456789,
    event: 'chat.message.sent',
    version: 1,
    method: 'webhook',
    created_at: '2026-12-17T12:00:00Z',
    updated_at: '2026-12-17T12:00:00Z',
    ...overrides,
  };
}

function setup(routes: Parameters<typeof fakeFetch>[0] = {}) {
  const kick = fakeFetch(routes);
  return { kick, api: createKickApi(kick.fetch) };
}

describe('Kick events API', () => {
  it("finds the channel's chat subscription, filtered by broadcaster", async () => {
    const { kick, api } = setup({
      [LIST]: json({
        data: [
          subscription({ id: 'follow', event: 'channel.followed' }),
          subscription({ id: 'v2', version: 2 }),
          subscription({ id: 'other', broadcaster_user_id: 1 }),
          subscription({ id: 'chat' }),
        ],
        message: 'OK',
      }),
    });
    expect(await api.findChatSubscription('tok', '123456789')).toBe('chat');
    const [request] = kick.requests;
    expect(new URL(request?.url ?? '').searchParams.get('broadcaster_user_id')).toBe('123456789');
    expect(request?.headers.authorization).toBe('Bearer tok');
  });

  it('finds nothing in an empty list', async () => {
    const { api } = setup({ [LIST]: json({ data: [], message: 'OK' }) });
    expect(await api.findChatSubscription('tok', '123456789')).toBeNull();
  });

  it('subscribes to chat.message.sent v1 by webhook and returns the id', async () => {
    const { kick, api } = setup({
      [CREATE]: json({
        data: [{ name: 'chat.message.sent', version: 1, subscription_id: '01JHNEW', error: '' }],
        message: 'OK',
      }),
    });
    expect(await api.subscribeToChat('tok')).toBe('01JHNEW');
    expect(kick.requests[0]?.body).toEqual({
      method: 'webhook',
      events: [{ name: 'chat.message.sent', version: 1 }],
    });
  });

  it('fails when Kick answers 200 with a per-event error or no id', async () => {
    const failed = setup({
      [CREATE]: json({ data: [{ name: 'chat.message.sent', version: 1, error: 'limit reached' }] }),
    });
    await expect(failed.api.subscribeToChat('tok')).rejects.toThrow(
      new KickSubscriptionError('limit reached'),
    );
    const empty = setup({ [CREATE]: json({ data: [] }) });
    await expect(empty.api.subscribeToChat('tok')).rejects.toBeInstanceOf(KickSubscriptionError);
  });

  it('throws KickApiError with the status on an HTTP error', async () => {
    const { api } = setup({ [CREATE]: json({ message: 'Unauthorized' }, 401) });
    await expect(api.subscribeToChat('tok')).rejects.toMatchObject({
      constructor: KickApiError,
      status: 401,
      endpoint: 'subscribe',
    });
  });

  it('unsubscribes by id, and an already deleted subscription counts as done', async () => {
    const { kick, api } = setup({ [DELETE]: { status: 204 } });
    await api.unsubscribe('tok', ['a', 'b']);
    expect(new URL(kick.requests[0]?.url ?? '').searchParams.getAll('id')).toEqual(['a', 'b']);

    kick.on(DELETE, json({ message: 'Not found' }, 404));
    await expect(api.unsubscribe('tok', ['a'])).resolves.toBeUndefined();
    kick.on(DELETE, json({ message: 'error' }, 500));
    await expect(api.unsubscribe('tok', ['a'])).rejects.toBeInstanceOf(KickApiError);

    await api.unsubscribe('tok', []);
    expect(kick.requests).toHaveLength(3);
  });

  it("lists every chat subscription of the app, or one broadcaster's", async () => {
    const { kick, api } = setup({
      [LIST]: json({
        data: [
          subscription({ id: 'follow', event: 'channel.followed' }),
          subscription({ id: 'a', broadcaster_user_id: 1 }),
          subscription({ id: 'b', broadcaster_user_id: 2 }),
        ],
        message: 'OK',
      }),
    });
    expect(await api.listChatSubscriptions('app')).toEqual([
      { id: 'a', broadcasterId: '1' },
      { id: 'b', broadcasterId: '2' },
    ]);
    expect(new URL(kick.requests[0]?.url ?? '').searchParams.has('broadcaster_user_id')).toBe(
      false,
    );
    expect(await api.listChatSubscriptions('app', '2')).toEqual([{ id: 'b', broadcasterId: '2' }]);
  });
});
