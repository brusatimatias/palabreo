import type { ChatMessage } from '@palabreo/shared';
import { describe, expect, it, vi } from 'vitest';
import { KickChatAdapter, SUBSCRIPTION_CHECK_MS } from '../../../src/adapters/kick/kick-adapter';
import { parseKickChatMessage } from '../../../src/adapters/kick/webhook';
import { ChatAuthError, type ConnectedChannel } from '../../../src/adapters/types';
import { KickApiError } from '../../../src/auth/kick-oauth';
import { chatPayload } from '../../helpers/kick-webhook';

const CHANNEL: ConnectedChannel = {
  channelId: 'channel-1',
  platform: 'kick',
  platformUserId: '123456789',
  login: 'kickstreamer',
};

function setup({ withAppToken = false } = {}) {
  const tokens = {
    accessToken: vi.fn((_channelId: string) => Promise.resolve('access-1')),
    refresh: vi.fn((_channelId: string) => Promise.resolve('access-2')),
  };
  const api = {
    findChatSubscription: vi.fn((_token: string, _broadcasterId: string) =>
      Promise.resolve<string | null>(null),
    ),
    listChatSubscriptions: vi.fn((_token: string, _broadcasterId?: string) =>
      Promise.resolve<{ id: string; broadcasterId: string }[]>([]),
    ),
    subscribeToChat: vi.fn((_token: string) => Promise.resolve('sub-1')),
    unsubscribe: vi.fn((_token: string, _ids: string[]) => Promise.resolve()),
  };
  const errors: unknown[] = [];
  const appToken = {
    get: vi.fn(() => Promise.resolve('app-1')),
    invalidate: vi.fn(),
  };
  const checks = { callback: null as (() => void) | null, intervalMs: 0, cancelled: 0 };
  const adapter = new KickChatAdapter({
    tokens,
    api,
    appToken: withAppToken ? appToken : undefined,
    onError: (_channelId, error) => errors.push(error),
    every: (callback, intervalMs) => {
      checks.callback = callback;
      checks.intervalMs = intervalMs;
      return { cancel: () => (checks.cancelled += 1) };
    },
  });
  const messages: ChatMessage[] = [];
  adapter.onMessage((message) => messages.push(message));
  const deliver = (payload = chatPayload()) =>
    adapter.handleChatEvent(parseKickChatMessage(payload)!, 1000);
  return { adapter, tokens, api, appToken, checks, errors, messages, deliver };
}

describe('KickChatAdapter', () => {
  it("subscribes with the streamer's token and routes its chat to the channel", async () => {
    const { adapter, api, messages, deliver } = setup();
    await adapter.connect(CHANNEL);
    expect(api.findChatSubscription).toHaveBeenCalledWith('access-1', '123456789');
    expect(api.subscribeToChat).toHaveBeenCalledWith('access-1');
    expect(adapter.isConnected('channel-1')).toBe(true);

    deliver(chatPayload({ content: 'camino' }));
    expect(messages).toEqual([
      {
        platform: 'kick',
        channelId: 'channel-1',
        userId: '987654321',
        username: 'sender_name',
        text: 'camino',
        receivedAt: 1000,
      },
    ]);
  });

  it('reuses an existing subscription instead of creating another', async () => {
    const { adapter, api } = setup();
    api.findChatSubscription.mockResolvedValueOnce('sub-old');
    await adapter.connect(CHANNEL);
    expect(api.subscribeToChat).not.toHaveBeenCalled();
    await adapter.disconnect('channel-1');
    expect(api.unsubscribe).toHaveBeenCalledWith('access-1', ['sub-old']);
  });

  it('drops events for broadcasters that are not connected here', async () => {
    const { adapter, messages, deliver } = setup();
    deliver();
    await adapter.connect(CHANNEL);
    deliver(chatPayload({ broadcasterId: 555 }));
    expect(messages).toHaveLength(0);
  });

  it('connects once: a second connect is a no-op', async () => {
    const { adapter, api } = setup();
    await adapter.connect(CHANNEL);
    await adapter.connect(CHANNEL);
    expect(api.findChatSubscription).toHaveBeenCalledTimes(1);
  });

  it('disconnect forgets the channel and deletes its subscription', async () => {
    const { adapter, api, messages, deliver } = setup();
    await adapter.connect(CHANNEL);
    await adapter.disconnect('channel-1');
    expect(api.unsubscribe).toHaveBeenCalledWith('access-1', ['sub-1']);
    expect(adapter.isConnected('channel-1')).toBe(false);
    deliver();
    expect(messages).toHaveLength(0);
  });

  it('a failed unsubscribe is reported, not thrown, and never refreshes the token', async () => {
    const { adapter, api, tokens, errors, deliver, messages } = setup();
    await adapter.connect(CHANNEL);
    api.unsubscribe.mockRejectedValueOnce(new KickApiError('unsubscribe', 401));
    await expect(adapter.disconnect('channel-1')).resolves.toBeUndefined();
    expect(errors).toHaveLength(1);
    expect(tokens.refresh).not.toHaveBeenCalled();
    deliver();
    expect(messages).toHaveLength(0);
  });

  it('a disconnect during connect cancels it and removes the new subscription', async () => {
    const { adapter, api } = setup();
    let finish!: (id: string) => void;
    api.subscribeToChat.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const connecting = adapter.connect(CHANNEL);
    await vi.waitFor(() => expect(api.subscribeToChat).toHaveBeenCalled());
    await adapter.disconnect('channel-1');
    finish('sub-late');
    await expect(connecting).rejects.toThrow(/disconnected while connecting/);
    expect(adapter.isConnected('channel-1')).toBe(false);
    expect(api.unsubscribe).toHaveBeenCalledWith('access-1', ['sub-late']);
  });

  it('refreshes the token once on a 401 and retries', async () => {
    const { adapter, api, tokens } = setup();
    api.findChatSubscription.mockRejectedValueOnce(new KickApiError('subscriptions list', 401));
    await adapter.connect(CHANNEL);
    expect(tokens.refresh).toHaveBeenCalledTimes(1);
    expect(api.subscribeToChat).toHaveBeenCalledWith('access-2');
  });

  it('needs a new login on a 403, or when the renewed token is also rejected', async () => {
    const forbidden = setup();
    forbidden.api.subscribeToChat.mockRejectedValueOnce(new KickApiError('subscribe', 403));
    await expect(forbidden.adapter.connect(CHANNEL)).rejects.toBeInstanceOf(ChatAuthError);
    expect(forbidden.tokens.refresh).not.toHaveBeenCalled();
    expect(forbidden.adapter.isConnected('channel-1')).toBe(false);

    const rejected = setup();
    rejected.api.findChatSubscription.mockRejectedValue(
      new KickApiError('subscriptions list', 401),
    );
    await expect(rejected.adapter.connect(CHANNEL)).rejects.toBeInstanceOf(ChatAuthError);
  });

  it('passes on ChatAuthError from the tokens, and keeps other failures plain', async () => {
    const lost = setup();
    lost.tokens.accessToken.mockRejectedValueOnce(new ChatAuthError('no tokens'));
    await expect(lost.adapter.connect(CHANNEL)).rejects.toBeInstanceOf(ChatAuthError);

    const down = setup();
    down.api.subscribeToChat.mockRejectedValueOnce(new KickApiError('subscribe', 500));
    const error = await down.adapter.connect(CHANNEL).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KickApiError);
    expect(down.tokens.refresh).not.toHaveBeenCalled();
  });

  it('disconnectAll forgets every channel', async () => {
    const { adapter, messages, deliver } = setup();
    await adapter.connect(CHANNEL);
    adapter.disconnectAll();
    deliver();
    expect(messages).toHaveLength(0);
  });
});

const sub = (id: string, broadcasterId = CHANNEL.platformUserId) => ({ id, broadcasterId });

describe('KickChatAdapter: orphan sweep on boot (§12)', () => {
  it("deletes every chat subscription a previous run left, with the app's token", async () => {
    const { adapter, api } = setup({ withAppToken: true });
    api.listChatSubscriptions.mockResolvedValueOnce([sub('old-1'), sub('old-2', '7')]);
    expect(await adapter.sweepOrphans()).toBe(2);
    expect(api.listChatSubscriptions).toHaveBeenCalledWith('app-1');
    expect(api.unsubscribe).toHaveBeenCalledWith('app-1', ['old-1', 'old-2']);
  });

  it('deletes in batches of 50', async () => {
    const { adapter, api } = setup({ withAppToken: true });
    const many = Array.from({ length: 120 }, (_, i) => sub(`s${i}`));
    api.listChatSubscriptions.mockResolvedValueOnce(many);
    expect(await adapter.sweepOrphans()).toBe(120);
    expect(api.unsubscribe.mock.calls.map(([, ids]) => ids.length)).toEqual([50, 50, 20]);
  });

  it('makes connects wait for it, so it never deletes a subscription they reuse', async () => {
    const { adapter, api } = setup({ withAppToken: true });
    let finishList: (subs: ReturnType<typeof sub>[]) => void = () => {};
    api.listChatSubscriptions.mockImplementationOnce(
      () => new Promise((resolve) => (finishList = resolve)),
    );
    const sweep = adapter.sweepOrphans();
    const connect = adapter.connect(CHANNEL);
    await Promise.resolve();
    expect(api.findChatSubscription).not.toHaveBeenCalled();

    finishList([sub('old')]);
    await sweep;
    await connect;
    expect(api.unsubscribe).toHaveBeenCalledWith('app-1', ['old']);
    expect(api.findChatSubscription).toHaveBeenCalledOnce();
    expect(adapter.isConnected('channel-1')).toBe(true);
  });

  it('rejects when Kick fails, and connects still go on', async () => {
    const { adapter, api } = setup({ withAppToken: true });
    api.listChatSubscriptions.mockRejectedValueOnce(new KickApiError('subscriptions list', 500));
    const sweep = adapter.sweepOrphans();
    const connect = adapter.connect(CHANNEL);
    await expect(sweep).rejects.toBeInstanceOf(KickApiError);
    await connect;
    expect(adapter.isConnected('channel-1')).toBe(true);
  });

  it('asks for a new app token once when Kick answers 401', async () => {
    const { adapter, api, appToken } = setup({ withAppToken: true });
    api.listChatSubscriptions
      .mockRejectedValueOnce(new KickApiError('subscriptions list', 401))
      .mockResolvedValueOnce([]);
    expect(await adapter.sweepOrphans()).toBe(0);
    expect(appToken.invalidate).toHaveBeenCalledOnce();
    expect(appToken.get).toHaveBeenCalledTimes(2);
  });

  it('does nothing without an app token', async () => {
    const { adapter, api } = setup();
    expect(await adapter.sweepOrphans()).toBe(0);
    expect(api.listChatSubscriptions).not.toHaveBeenCalled();
  });
});

describe('KickChatAdapter: subscriptions Kick drops (§12)', () => {
  it('checks every 10 minutes only while channels are connected', async () => {
    const { adapter, checks } = setup({ withAppToken: true });
    expect(checks.callback).toBeNull();
    await adapter.connect(CHANNEL);
    expect(checks.intervalMs).toBe(SUBSCRIPTION_CHECK_MS);
    await adapter.disconnect('channel-1');
    expect(checks.cancelled).toBe(1);
  });

  it('keeps a channel whose subscription is still there', async () => {
    const { adapter, api } = setup({ withAppToken: true });
    const statuses: string[] = [];
    adapter.onStatusChange((_channelId, status) => statuses.push(status));
    await adapter.connect(CHANNEL);
    api.listChatSubscriptions.mockResolvedValueOnce([sub('sub-1')]);
    await adapter.checkSubscriptions();
    expect(api.listChatSubscriptions).toHaveBeenCalledWith('app-1', '123456789');
    expect(statuses).toEqual([]);
    expect(adapter.isConnected('channel-1')).toBe(true);
  });

  it('forgets a channel whose subscription is gone and reports error', async () => {
    const { adapter, api, checks, deliver, messages } = setup({ withAppToken: true });
    const statuses: [string, string][] = [];
    adapter.onStatusChange((channelId, status) => statuses.push([channelId, status]));
    await adapter.connect(CHANNEL);
    api.listChatSubscriptions.mockResolvedValueOnce([]);
    checks.callback?.();
    await vi.waitFor(() => expect(statuses).toEqual([['channel-1', 'error']]));
    expect(adapter.isConnected('channel-1')).toBe(false);
    expect(checks.cancelled).toBe(1);
    deliver();
    expect(messages).toHaveLength(0);
  });

  it('changes nothing when the lookup fails', async () => {
    const { adapter, api, errors } = setup({ withAppToken: true });
    await adapter.connect(CHANNEL);
    const failure = new KickApiError('subscriptions list', 503);
    api.listChatSubscriptions.mockRejectedValueOnce(failure);
    await adapter.checkSubscriptions();
    expect(errors).toEqual([failure]);
    expect(adapter.isConnected('channel-1')).toBe(true);
  });
});
