import type { ChatMessage, ConnectionStatus } from '@palabreo/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EVENTSUB_URL } from '../../../src/adapters/twitch/eventsub';
import {
  type EventSubSocket,
  KEEPALIVE_GRACE_MS,
  RECONNECT_MAX_MS,
  TwitchChatAdapter,
  WELCOME_TIMEOUT_MS,
  reconnectDelay,
} from '../../../src/adapters/twitch/twitch-adapter';
import { ChatAuthError, type ConnectedChannel } from '../../../src/adapters/types';
import { TwitchApiError } from '../../../src/auth/twitch-oauth';
import {
  BROADCASTER_ID,
  chatEvent,
  keepalive,
  notification,
  reconnect,
  revocation,
  welcome,
} from './fixtures';

const CHANNEL: ConnectedChannel = {
  channelId: 'channel-1',
  platform: 'twitch',
  platformUserId: BROADCASTER_ID,
  login: 'streamer',
};

class FakeSocket implements EventSubSocket {
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  closed: number | null = null;

  constructor(readonly url: string) {}

  /** Twitch sends a frame. */
  receive(data: string) {
    this.onmessage?.({ data });
  }

  /** The connection drops (or Twitch closes it with a code). */
  drop(code = 1006) {
    this.onerror?.({});
    this.onclose?.({ code });
  }

  close(code = 1000) {
    this.closed = code;
  }
}

function setup() {
  const sockets: FakeSocket[] = [];
  let authLost: ((error: ChatAuthError) => void) | null = null;
  const tokens = {
    validate: vi.fn((_channelId: string) => Promise.resolve('access-1')),
    accessToken: vi.fn((_channelId: string) => Promise.resolve('access-1')),
    refresh: vi.fn((_channelId: string) => Promise.resolve('access-2')),
    watch: vi.fn((_channelId: string, onAuthLost: (error: ChatAuthError) => void) => {
      authLost = onAuthLost;
    }),
    unwatch: vi.fn(),
  };
  const helix = {
    subscribeToChat: vi.fn(
      (_token: string, _request: { sessionId: string; broadcasterId: string }) => Promise.resolve(),
    ),
  };
  const errors: unknown[] = [];
  const adapter = new TwitchChatAdapter({
    tokens,
    helix,
    onError: (_channelId, error) => errors.push(error),
    createSocket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    now: () => 42,
    // No jitter: delays are exactly 1 s, 2 s, 4 s…
    random: () => 0.5,
  });
  const messages: ChatMessage[] = [];
  const statuses: ConnectionStatus[] = [];
  adapter.onMessage((message) => messages.push(message));
  adapter.onStatusChange((_channelId, status) => statuses.push(status));

  const last = () => {
    const socket = sockets.at(-1);
    if (!socket) throw new Error('No socket opened');
    return socket;
  };

  /** Connects, answering the first socket's welcome. */
  async function connect(sessionId = 'session-1') {
    const connecting = adapter.connect(CHANNEL);
    await flush();
    last().receive(welcome(sessionId));
    await connecting;
    return last();
  }

  return {
    adapter,
    tokens,
    helix,
    errors,
    messages,
    statuses,
    sockets,
    last,
    connect,
    authLost: (error: ChatAuthError) => authLost?.(error),
  };
}

/** Lets pending promises (token lookups, subscribe calls) settle. */
const flush = () => vi.advanceTimersByTimeAsync(0);

const KEEPALIVE_MS = 30_000;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('TwitchChatAdapter', () => {
  it('validates the token, subscribes on welcome as the broadcaster, then watches the token', async () => {
    const t = setup();
    const connecting = t.adapter.connect(CHANNEL);
    let done = false;
    void connecting.then(() => (done = true));
    await flush();

    expect(t.tokens.validate).toHaveBeenCalledWith('channel-1');
    expect(t.sockets).toHaveLength(1);
    expect(t.last().url).toBe(EVENTSUB_URL);
    expect(done).toBe(false);

    t.last().receive(welcome('session-xyz'));
    await connecting;
    expect(t.helix.subscribeToChat).toHaveBeenCalledWith('access-1', {
      sessionId: 'session-xyz',
      broadcasterId: BROADCASTER_ID,
    });
    expect(t.tokens.watch).toHaveBeenCalledWith('channel-1', expect.any(Function));
    expect(t.adapter.isConnected('channel-1')).toBe(true);

    // A second connect for the same channel opens nothing.
    await t.adapter.connect(CHANNEL);
    expect(t.sockets).toHaveLength(1);
  });

  it('delivers chat messages once each, and only the channel own chat', async () => {
    const t = setup();
    const socket = await t.connect();
    socket.receive(notification(chatEvent(), 'n-1'));
    socket.receive(notification(chatEvent(), 'n-1'));
    socket.receive(notification(chatEvent({ source_broadcaster_user_id: '999' }), 'n-2'));
    socket.receive(notification(chatEvent({ message: { text: 'cama' } }), 'n-3'));

    expect(t.messages).toEqual([
      expect.objectContaining({ channelId: 'channel-1', text: 'camino', receivedAt: 42 }),
      expect.objectContaining({ text: 'cama' }),
    ]);
  });

  it('renews a rejected token once while subscribing', async () => {
    const t = setup();
    t.helix.subscribeToChat.mockRejectedValueOnce(new TwitchApiError('eventsub subscribe', 401));
    await t.connect();
    expect(t.tokens.refresh).toHaveBeenCalledWith('channel-1');
    expect(t.helix.subscribeToChat).toHaveBeenLastCalledWith('access-2', expect.anything());
    expect(t.adapter.isConnected('channel-1')).toBe(true);
  });

  it('gives up with ChatAuthError when the renewed token is rejected too', async () => {
    const t = setup();
    t.helix.subscribeToChat.mockRejectedValue(new TwitchApiError('eventsub subscribe', 401));
    const connecting = t.adapter.connect(CHANNEL);
    await flush();
    t.last().receive(welcome());
    await expect(connecting).rejects.toBeInstanceOf(ChatAuthError);
    expect(t.last().closed).toBe(1000);
    expect(t.adapter.isConnected('channel-1')).toBe(false);
    expect(t.tokens.watch).not.toHaveBeenCalled();
  });

  it('fails the connect when the token is invalid or the socket closes before its welcome', async () => {
    const t = setup();
    t.tokens.validate.mockRejectedValueOnce(new ChatAuthError());
    await expect(t.adapter.connect(CHANNEL)).rejects.toBeInstanceOf(ChatAuthError);
    expect(t.sockets).toHaveLength(0);

    const connecting = t.adapter.connect(CHANNEL);
    await flush();
    t.last().drop(4003);
    await expect(connecting).rejects.toThrow(/before welcome \(4003\)/);
    expect(t.adapter.isConnected('channel-1')).toBe(false);
  });

  it('treats silence past the keepalive window as a dead connection and reconnects', async () => {
    const t = setup();
    const first = await t.connect();

    // Keepalives (and any message) keep it alive.
    await vi.advanceTimersByTimeAsync(KEEPALIVE_MS);
    first.receive(keepalive());
    await vi.advanceTimersByTimeAsync(KEEPALIVE_MS + KEEPALIVE_GRACE_MS - 1);
    expect(first.closed).toBeNull();

    await vi.advanceTimersByTimeAsync(1);
    expect(first.closed).toBe(1000);
    expect(t.statuses).toEqual(['connecting']);

    // After the backoff, a new session, subscribed again: events in between are lost.
    await vi.advanceTimersByTimeAsync(1_000);
    expect(t.sockets).toHaveLength(2);
    t.last().receive(welcome('session-2'));
    await flush();
    expect(t.helix.subscribeToChat).toHaveBeenLastCalledWith('access-1', {
      sessionId: 'session-2',
      broadcasterId: BROADCASTER_ID,
    });
    expect(t.statuses).toEqual(['connecting', 'connected']);
  });

  it('uses the keepalive window Twitch announces in the welcome', async () => {
    const t = setup();
    const connecting = t.adapter.connect(CHANNEL);
    await flush();
    t.last().receive(welcome('session-1', 10));
    await connecting;
    await vi.advanceTimersByTimeAsync(10_000 + KEEPALIVE_GRACE_MS);
    expect(t.sockets[0]?.closed).toBe(1000);
  });

  it('moves to the reconnect URL, keeping the old socket until the new welcome', async () => {
    const t = setup();
    const old = await t.connect();
    old.receive(reconnect('wss://eventsub.example/ws?id=2'));
    await flush();

    expect(t.sockets).toHaveLength(2);
    const next = t.last();
    expect(next.url).toBe('wss://eventsub.example/ws?id=2');
    // Until then, the old one still delivers.
    expect(old.closed).toBeNull();
    old.receive(notification(chatEvent(), 'n-1'));

    next.receive(welcome('session-1'));
    await flush();
    expect(old.closed).toBe(1000);
    // Subscriptions carry over: no new subscribe, no status change.
    expect(t.helix.subscribeToChat).toHaveBeenCalledTimes(1);
    expect(t.statuses).toEqual([]);

    next.receive(notification(chatEvent({ message: { text: 'cama' } }), 'n-2'));
    expect(t.messages.map((m) => m.text)).toEqual(['camino', 'cama']);

    // The old socket closing afterwards is expected, not a loss.
    old.drop(4004);
    await vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS);
    expect(t.sockets).toHaveLength(2);
  });

  it('starts over when the reconnect URL fails before its welcome', async () => {
    const t = setup();
    const old = await t.connect();
    old.receive(reconnect('wss://eventsub.example/ws?id=2'));
    await flush();
    t.last().drop(1006);
    await flush();

    expect(old.closed).toBe(1000);
    expect(t.statuses).toEqual(['connecting']);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(t.last().url).toBe(EVENTSUB_URL);
  });

  it('reconnects a dropped session with growing backoff until it works', async () => {
    const t = setup();
    (await t.connect()).drop(4006);
    expect(t.statuses).toEqual(['connecting']);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(t.sockets).toHaveLength(2);
    t.last().drop(1006);
    await flush();

    await vi.advanceTimersByTimeAsync(2_000 - 1);
    expect(t.sockets).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.sockets).toHaveLength(3);
    t.last().receive(welcome('session-3'));
    await flush();
    // Each attempt reports `connecting` (the failed one too), then `connected` once it works.
    expect(t.statuses).toEqual(['connecting', 'connecting', 'connected']);
    expect(t.adapter.isConnected('channel-1')).toBe(true);

    // A later drop starts from the shortest delay again.
    t.last().drop(1006);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(t.sockets).toHaveLength(4);
  });

  it('ends with authError when a reconnect finds the authorization gone', async () => {
    const t = setup();
    (await t.connect()).drop(1006);
    t.helix.subscribeToChat.mockRejectedValue(new TwitchApiError('eventsub subscribe', 401));
    await vi.advanceTimersByTimeAsync(1_000);
    t.last().receive(welcome('session-2'));
    await flush();

    expect(t.statuses).toEqual(['connecting', 'authError']);
    expect(t.adapter.isConnected('channel-1')).toBe(false);
    await vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS * 2);
    expect(t.sockets).toHaveLength(2);
  });

  it('ends with authError on an authorization revocation, error on any other', async () => {
    const t = setup();
    const socket = await t.connect();
    socket.receive(revocation('authorization_revoked'));
    expect(t.statuses).toEqual(['authError']);
    expect(socket.closed).toBe(1000);
    expect(t.tokens.unwatch).toHaveBeenCalledWith('channel-1');
    expect(t.adapter.isConnected('channel-1')).toBe(false);
    await vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS * 2);
    expect(t.sockets).toHaveLength(1);

    const again = await t.connect();
    again.receive(revocation('version_removed'));
    expect(t.statuses).toEqual(['authError', 'error']);
  });

  it('ends with authError when the hourly validation loses the authorization', async () => {
    const t = setup();
    const socket = await t.connect();
    t.authLost(new ChatAuthError());
    expect(t.statuses).toEqual(['authError']);
    expect(socket.closed).toBe(1000);
    expect(t.adapter.isConnected('channel-1')).toBe(false);
  });

  it('disconnects for good: socket closed, pending reconnect cancelled, validation stopped', async () => {
    const t = setup();
    (await t.connect()).drop(1006);
    await t.adapter.disconnect('channel-1');
    expect(t.tokens.unwatch).toHaveBeenCalledWith('channel-1');
    await vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS * 2);
    expect(t.sockets).toHaveLength(1);
    expect(t.adapter.isConnected('channel-1')).toBe(false);

    const socket = await t.connect();
    t.adapter.disconnectAll();
    expect(socket.closed).toBe(1000);
    socket.receive(notification());
    expect(t.messages).toEqual([]);
  });
});

describe('TwitchChatAdapter edge cases', () => {
  it('gives up on a socket that never says welcome', async () => {
    const t = setup();
    const connecting = t.adapter.connect(CHANNEL);
    const failed = expect(connecting).rejects.toThrow(/no welcome/);
    await vi.advanceTimersByTimeAsync(WELCOME_TIMEOUT_MS);
    await failed;
    expect(t.sockets[0]?.closed).toBe(1000);
    expect(t.adapter.isConnected('channel-1')).toBe(false);
  });

  it('keeps retrying when a reconnect never gets its welcome', async () => {
    const t = setup();
    (await t.connect()).drop(1006);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(t.sockets).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(WELCOME_TIMEOUT_MS);
    expect(t.sockets[1]?.closed).toBe(1000);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(t.sockets).toHaveLength(3);
  });

  it('disconnecting while connecting closes the socket, rejects, and watches nothing', async () => {
    const t = setup();
    const connecting = t.adapter.connect(CHANNEL);
    await flush();
    await t.adapter.disconnect('channel-1');
    await expect(connecting).rejects.toThrow();
    expect(t.sockets[0]?.closed).toBe(1000);
    expect(t.tokens.watch).not.toHaveBeenCalled();
    t.sockets[0]?.receive(welcome());
    await flush();
    expect(t.helix.subscribeToChat).not.toHaveBeenCalled();
  });

  it('disconnecting during a reconnect closes the socket it was opening', async () => {
    const t = setup();
    (await t.connect()).drop(1006);
    await vi.advanceTimersByTimeAsync(1_000);
    await t.adapter.disconnect('channel-1');
    expect(t.sockets[1]?.closed).toBe(1000);
    t.sockets[1]?.receive(welcome('session-2'));
    await vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS * 2);
    expect(t.sockets).toHaveLength(2);
    expect(t.statuses).toEqual(['connecting']);
  });

  it('ignores a second session_reconnect while the first is pending', async () => {
    const t = setup();
    const old = await t.connect();
    old.receive(reconnect('wss://eventsub.example/ws?id=2'));
    old.receive(reconnect('wss://eventsub.example/ws?id=3'));
    await flush();
    expect(t.sockets.map((s) => s.url)).toEqual([EVENTSUB_URL, 'wss://eventsub.example/ws?id=2']);
  });

  it('drops a pending session_reconnect socket once the old session dies', async () => {
    const t = setup();
    const old = await t.connect();
    old.receive(reconnect('wss://eventsub.example/ws?id=2'));
    await flush();
    const moving = t.last();

    old.drop(4004);
    expect(moving.closed).toBe(1000);
    // Its late welcome changes nothing; the fresh reconnect subscribes again.
    moving.receive(welcome('session-1'));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(t.last().url).toBe(EVENTSUB_URL);
    t.last().receive(welcome('session-3'));
    await flush();
    expect(t.helix.subscribeToChat).toHaveBeenLastCalledWith('access-1', {
      sessionId: 'session-3',
      broadcasterId: BROADCASTER_ID,
    });
    expect(t.statuses).toEqual(['connecting', 'connected']);
    expect(t.errors).toEqual([]);
  });

  it('asks for a new login when Twitch refuses the subscription (403)', async () => {
    const t = setup();
    t.helix.subscribeToChat.mockRejectedValue(new TwitchApiError('eventsub subscribe', 403));
    const connecting = t.adapter.connect(CHANNEL);
    await flush();
    t.last().receive(welcome());
    await expect(connecting).rejects.toBeInstanceOf(ChatAuthError);
    expect(t.tokens.refresh).not.toHaveBeenCalled();
  });
});

describe('reconnectDelay', () => {
  it('doubles from 1 s up to 30 s, with ±20 % jitter', () => {
    const exact = [0, 1, 2, 3, 4, 5, 10].map((attempt) => reconnectDelay(attempt, () => 0.5));
    expect(exact).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]);
    expect(reconnectDelay(0, () => 0)).toBe(800);
    expect(reconnectDelay(0, () => 1)).toBe(1_200);
    expect(reconnectDelay(10, () => 1)).toBe(RECONNECT_MAX_MS);
  });
});
