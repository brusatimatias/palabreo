import type { ChatMessage } from '@palabreo/shared';
import { describe, expect, it, vi } from 'vitest';
import { KickChatAdapter } from '../../../src/adapters/kick/kick-adapter';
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

function setup() {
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
  const adapter = new KickChatAdapter({
    tokens,
    api,
    onError: (_channelId, error) => errors.push(error),
  });
  const messages: ChatMessage[] = [];
  adapter.onMessage((message) => messages.push(message));
  const deliver = (payload = chatPayload()) =>
    adapter.handleChatEvent(parseKickChatMessage(payload)!, 1000);
  return { adapter, tokens, api, errors, messages, deliver };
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
