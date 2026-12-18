import type { ChatMessage, ConnectionStatus } from '@palabreo/shared';
import { describe, expect, it, vi } from 'vitest';
import { ChatService } from '../../src/adapters/chat-service';
import { DevChatAdapter } from '../../src/adapters/dev/dev-adapter';
import { type ChatAdapter, ChatAuthError, type ConnectedChannel } from '../../src/adapters/types';

const CHANNEL: ConnectedChannel = {
  channelId: 'channel-1',
  platform: 'dev',
  platformUserId: 'dev-streamer',
  login: 'dev',
};

function setup(adapters: ChatAdapter[] = [new DevChatAdapter(() => 42)]) {
  const messages: ChatMessage[] = [];
  const statuses: [string, ConnectionStatus][] = [];
  const errors: unknown[] = [];
  let now = 0;
  const service = new ChatService({
    adapters,
    onMessage: (message) => messages.push(message),
    onStatus: (channelId, status) => statuses.push([channelId, status]),
    onError: (_channelId, error) => errors.push(error),
    now: () => now,
  });
  return { service, messages, statuses, errors, setNow: (value: number) => (now = value) };
}

describe('DevChatAdapter', () => {
  it('turns simulated messages into chat messages; the name is the player', async () => {
    const adapter = new DevChatAdapter(() => 42);
    const received: ChatMessage[] = [];
    adapter.onMessage((message) => received.push(message));
    await adapter.connect(CHANNEL);
    adapter.simulate('channel-1', { username: 'Ana', text: 'casa' });

    expect(received).toEqual([
      {
        platform: 'dev',
        channelId: 'channel-1',
        userId: 'dev:ana',
        username: 'Ana',
        text: 'casa',
        receivedAt: 42,
      },
    ]);
  });

  it('refuses messages for a channel that is not connected', async () => {
    const adapter = new DevChatAdapter();
    expect(() => adapter.simulate('channel-1', { username: 'ana', text: 'casa' })).toThrow();
    await adapter.connect(CHANNEL);
    await adapter.disconnect('channel-1');
    expect(adapter.isConnected('channel-1')).toBe(false);
  });
});

describe('ChatService', () => {
  it('connects a channel once and reports connecting, then connected', async () => {
    const { service, statuses } = setup();
    await service.connect(CHANNEL);
    await service.connect(CHANNEL);

    expect(service.isConnected('channel-1')).toBe(true);
    expect(statuses).toEqual([
      ['channel-1', 'connecting'],
      ['channel-1', 'connected'],
    ]);
  });

  it('shares one connection between concurrent calls', async () => {
    const connect = vi.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));
    const adapter: ChatAdapter = {
      platform: 'twitch',
      connect,
      disconnect: () => Promise.resolve(),
      onMessage: () => {},
    };
    const { service, statuses } = setup([adapter]);
    const channel = { ...CHANNEL, platform: 'twitch' as const };
    await Promise.all([service.connect(channel), service.connect(channel)]);
    expect(connect).toHaveBeenCalledOnce();
    expect(statuses.map(([, status]) => status)).toEqual(['connecting', 'connected']);
  });

  it('keeps an engine failure away from the adapter', async () => {
    const adapter = new DevChatAdapter();
    const errors: unknown[] = [];
    const service = new ChatService({
      adapters: [adapter],
      onMessage: () => {
        throw new Error('engine bug');
      },
      onStatus: () => {},
      onError: (_channel, error) => errors.push(error),
    });
    await service.connect(CHANNEL);
    expect(() => adapter.simulate('channel-1', { username: 'ana', text: 'casa' })).not.toThrow();
    expect(errors).toEqual([new Error('engine bug')]);
  });

  it('reports an error when the platform has no adapter or the connection fails', async () => {
    const failing: ChatAdapter = {
      platform: 'twitch',
      connect: () => Promise.reject(new Error('token revoked')),
      disconnect: () => Promise.resolve(),
      onMessage: () => {},
    };
    const { service, statuses, errors } = setup([failing]);
    await service.connect({ ...CHANNEL, platform: 'twitch' });
    await service.connect({ ...CHANNEL, channelId: 'channel-2', platform: 'kick' });

    expect(statuses.map(([, status]) => status)).toEqual([
      'connecting',
      'error',
      'connecting',
      'error',
    ]);
    expect(errors).toEqual([new Error('token revoked'), new Error('No chat adapter for kick')]);
    expect(service.isConnected('channel-1')).toBe(false);
  });

  it('forwards messages through the per-user limit', async () => {
    const adapter = new DevChatAdapter();
    const { service, messages } = setup([adapter]);
    await service.connect(CHANNEL);
    for (let i = 0; i < 8; i++) adapter.simulate('channel-1', { username: 'ana', text: `w${i}` });
    adapter.simulate('channel-1', { username: 'beto', text: 'casa' });

    expect(messages.map((m) => m.text)).toEqual(['w0', 'w1', 'w2', 'w3', 'w4', 'casa']);
  });

  it('passes on status changes the adapter detects, and disconnects', async () => {
    let report: (channelId: string, status: ConnectionStatus) => void = () => {};
    const disconnect = vi.fn(() => Promise.resolve());
    const adapter: ChatAdapter = {
      platform: 'twitch',
      connect: () => Promise.resolve(),
      disconnect,
      onMessage: () => {},
      onStatusChange: (handler) => (report = handler),
    };
    const { service, statuses } = setup([adapter]);
    const channel = { ...CHANNEL, platform: 'twitch' as const };
    await service.connect(channel);
    report('channel-1', 'error');
    expect(service.isConnected('channel-1')).toBe(false);

    await service.connect(channel);
    await service.disconnect('channel-1', 'twitch');
    expect(disconnect).toHaveBeenCalledWith('channel-1');
    expect(statuses.map(([, status]) => status)).toEqual([
      'connecting',
      'connected',
      'error',
      'connecting',
      'connected',
      'disconnected',
    ]);
  });

  it('reports authError when the platform no longer accepts the credentials', async () => {
    const adapter: ChatAdapter = {
      platform: 'twitch',
      connect: () => Promise.reject(new ChatAuthError()),
      disconnect: () => Promise.resolve(),
      onMessage: () => {},
    };
    const { service, statuses } = setup([adapter]);
    await service.connect({ ...CHANNEL, platform: 'twitch' });
    expect(statuses.map(([, status]) => status)).toEqual(['connecting', 'authError']);
    expect(service.isConnected('channel-1')).toBe(false);
  });

  it('leaves a channel alone while its adapter reconnects it, and counts it once back', async () => {
    let report: (channelId: string, status: ConnectionStatus) => void = () => {};
    const connect = vi.fn(() => Promise.resolve());
    const adapter: ChatAdapter = {
      platform: 'twitch',
      connect,
      disconnect: () => Promise.resolve(),
      onMessage: () => {},
      onStatusChange: (handler) => (report = handler),
    };
    const { service, statuses } = setup([adapter]);
    const channel = { ...CHANNEL, platform: 'twitch' as const };
    await service.connect(channel);

    report('channel-1', 'connecting');
    expect(service.isConnected('channel-1')).toBe(false);
    // A dashboard opening meanwhile doesn't start a second connection nor report anything.
    await service.connect(channel);
    expect(connect).toHaveBeenCalledTimes(1);

    report('channel-1', 'connected');
    expect(service.isConnected('channel-1')).toBe(true);
    await service.connect(channel);
    expect(connect).toHaveBeenCalledTimes(1);

    // Given up (authError): the next dashboard opening tries again.
    report('channel-1', 'authError');
    await service.connect(channel);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(statuses.map(([, status]) => status)).toEqual([
      'connecting',
      'connected',
      'connecting',
      'connected',
      'authError',
      'connecting',
      'connected',
    ]);
  });

  it('waits for a connect in flight on disconnect, so disconnected is the last status', async () => {
    let rejectConnect: (error: Error) => void = () => {};
    const slow: ChatAdapter = {
      platform: 'kick',
      connect: () => new Promise((_resolve, reject) => (rejectConnect = reject)),
      // Like Kick's adapter: a disconnect cancels the pending connect, which then fails.
      disconnect: () => {
        rejectConnect(new Error('Channel disconnected while connecting'));
        return Promise.resolve();
      },
      onMessage: () => {},
    };
    const { service, statuses } = setup([slow]);
    const connecting = service.connect({ ...CHANNEL, platform: 'kick' });
    await service.disconnect('channel-1', 'kick');
    await connecting;

    expect(statuses.map(([, status]) => status)).toEqual(['connecting', 'error', 'disconnected']);
    expect(service.isConnected('channel-1')).toBe(false);
  });
});
