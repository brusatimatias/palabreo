// ChannelLifecycle with fake chat, engine and hub and manual timers: on-demand subscriptions,
// the 5-minute idle teardown and retries of a failed chat link (§12).
import type { ConnectionStatus } from '@palabreo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnectedChannel } from '../../src/adapters/types';
import type { GameState } from '../../src/engine';
import { ChannelEvents } from '../../src/realtime/channel-events';
import {
  CHAT_RETRY_DELAYS_MS,
  CHAT_RETRY_MAX_DELAY_MS,
  ChannelLifecycle,
  IDLE_TEARDOWN_MS,
} from '../../src/realtime/channel-lifecycle';

const CHANNEL: ConnectedChannel = {
  channelId: 'channel-1',
  platform: 'kick',
  platformUserId: '42',
  login: 'streamer',
};

let now: number;
let timers: { at: number; callback: () => void; active: boolean }[];

beforeEach(() => {
  now = 0;
  timers = [];
});

/** Moves the clock forward, firing the timers due by then, in order. */
async function advance(ms: number) {
  const to = now + ms;
  for (;;) {
    const due = timers.filter((t) => t.active && t.at <= to).sort((a, b) => a.at - b.at)[0];
    if (!due) break;
    now = due.at;
    due.active = false;
    due.callback();
    await Promise.resolve();
  }
  now = to;
  await new Promise((resolve) => setImmediate(resolve));
}

function setup() {
  let phase: GameState['phase'] | null = null;
  let clients = 0;
  const emptied: ((channelId: string) => void)[] = [];
  const channelEvents = new ChannelEvents();
  const chat = {
    connect: vi.fn((_channel: ConnectedChannel) => Promise.resolve()),
    disconnect: vi.fn((_channelId: string, _platform: string) => Promise.resolve()),
  };
  const engine = {
    getState: vi.fn(() => (phase === null ? undefined : ({ phase } as GameState))),
    release: vi.fn(),
  };
  const hub = {
    clientCount: vi.fn(() => clients),
    onChannelEmptied: (listener: (channelId: string) => void) => emptied.push(listener),
    forgetChannel: vi.fn(),
  };
  const errors: unknown[] = [];
  const tornDown: ConnectedChannel[] = [];
  const lifecycle = new ChannelLifecycle({
    chat,
    engine,
    hub,
    channelEvents,
    onError: (_channelId, error) => errors.push(error),
    onTeardown: (channel) => tornDown.push(channel),
    setTimer: (callback, delayMs) => {
      const timer = { at: now + delayMs, callback, active: true };
      timers.push(timer);
      return { cancel: () => (timer.active = false) };
    },
  });

  return {
    lifecycle,
    chat,
    engine,
    hub,
    errors,
    tornDown,
    /** The page's socket joined the hub. */
    join: () => (clients += 1),
    /** A socket closed; the hub reports the channel emptied when it was the last. */
    leave: () => {
      clients -= 1;
      if (clients === 0) for (const listener of emptied) listener(CHANNEL.channelId);
    },
    /** The game changed phase and the engine published it. */
    game: (next: GameState['phase'] | null) => {
      phase = next;
      channelEvents.publishEvents(CHANNEL.channelId, []);
    },
    status: (status: ConnectionStatus) => lifecycle.statusChanged(CHANNEL.channelId, status),
  };
}

/** Opens the game page: the upgrade starts the chat, then the socket joins. */
async function openPage(ctx: ReturnType<typeof setup>) {
  await ctx.lifecycle.pageOpened(CHANNEL);
  ctx.join();
}

describe('ChannelLifecycle: on-demand subscription (§12)', () => {
  it('connects the chat when the game page opens, once per channel', async () => {
    const ctx = setup();
    await openPage(ctx);
    await openPage(ctx);
    expect(ctx.chat.connect).toHaveBeenCalledTimes(2);
    expect(ctx.chat.connect).toHaveBeenCalledWith(CHANNEL);
    expect(ctx.lifecycle.isTracked(CHANNEL.channelId)).toBe(true);
  });

  it('tears the channel down after 5 minutes with no page and no game', async () => {
    const ctx = setup();
    await openPage(ctx);
    await advance(60_000);
    ctx.leave();

    await advance(IDLE_TEARDOWN_MS - 1);
    expect(ctx.chat.disconnect).not.toHaveBeenCalled();
    await advance(1);
    expect(ctx.chat.disconnect).toHaveBeenCalledWith(CHANNEL.channelId, 'kick');
    expect(ctx.engine.release).toHaveBeenCalledWith(CHANNEL.channelId);
    expect(ctx.hub.forgetChannel).toHaveBeenCalledWith(CHANNEL.channelId);
    expect(ctx.tornDown).toEqual([CHANNEL]);
    expect(ctx.lifecycle.isTracked(CHANNEL.channelId)).toBe(false);
  });

  it('keeps the chat while a page stays open', async () => {
    const ctx = setup();
    await openPage(ctx);
    await advance(3 * IDLE_TEARDOWN_MS);
    expect(ctx.chat.disconnect).not.toHaveBeenCalled();
  });

  it('keeps the chat while a game runs with no page, and counts from its end', async () => {
    const ctx = setup();
    await openPage(ctx);
    ctx.game('playing');
    ctx.leave();
    await advance(3 * IDLE_TEARDOWN_MS);
    expect(ctx.chat.disconnect).not.toHaveBeenCalled();
    // A room's players stay in memory while its game runs (the expiry sweep relies on it).
    expect(ctx.tornDown).toEqual([]);

    ctx.game('gameOver');
    await advance(IDLE_TEARDOWN_MS - 1);
    expect(ctx.chat.disconnect).not.toHaveBeenCalled();
    await advance(1);
    expect(ctx.chat.disconnect).toHaveBeenCalledOnce();
  });

  it('cancels the teardown when a page comes back in time', async () => {
    const ctx = setup();
    await openPage(ctx);
    ctx.leave();
    await advance(IDLE_TEARDOWN_MS - 1000);
    await openPage(ctx);
    await advance(IDLE_TEARDOWN_MS);
    expect(ctx.chat.disconnect).not.toHaveBeenCalled();
  });

  it('tears down a page whose upgrade never completed', async () => {
    const ctx = setup();
    await ctx.lifecycle.pageOpened(CHANNEL);
    await advance(IDLE_TEARDOWN_MS);
    expect(ctx.chat.disconnect).toHaveBeenCalledOnce();
  });

  it('connects again when a game starts (a failed link is retried at once)', async () => {
    const ctx = setup();
    await openPage(ctx);
    ctx.status('error');
    ctx.game('playing');
    expect(ctx.chat.connect).toHaveBeenCalledTimes(2);
    // Later events of the same running game don't connect again.
    ctx.game('playing');
    expect(ctx.chat.connect).toHaveBeenCalledTimes(2);
  });

  it('connects a page opened during a teardown only after the unsubscribe', async () => {
    const ctx = setup();
    let finishUnsubscribe: () => void = () => {};
    ctx.chat.disconnect.mockImplementationOnce(
      () => new Promise<void>((resolve) => (finishUnsubscribe = resolve)),
    );
    await openPage(ctx);
    ctx.leave();
    await advance(IDLE_TEARDOWN_MS);
    expect(ctx.chat.disconnect).toHaveBeenCalledOnce();

    const reopening = ctx.lifecycle.pageOpened(CHANNEL);
    await Promise.resolve();
    expect(ctx.chat.connect).toHaveBeenCalledTimes(1);
    finishUnsubscribe();
    await reopening;
    expect(ctx.chat.connect).toHaveBeenCalledTimes(2);
    // The reopened channel keeps its status in the hub.
    expect(ctx.hub.forgetChannel).not.toHaveBeenCalled();
  });

  it('reports a failed unsubscribe and still forgets the channel', async () => {
    const ctx = setup();
    ctx.chat.disconnect.mockRejectedValueOnce(new Error('kick down'));
    await openPage(ctx);
    ctx.leave();
    await advance(IDLE_TEARDOWN_MS);
    expect(ctx.errors).toEqual([new Error('kick down')]);
    expect(ctx.hub.forgetChannel).toHaveBeenCalledOnce();
  });
});

describe('ChannelLifecycle: retries', () => {
  it('retries a failed chat link with growing delays, then every minute', async () => {
    const ctx = setup();
    await openPage(ctx);
    const delays = [...CHAT_RETRY_DELAYS_MS, CHAT_RETRY_MAX_DELAY_MS, CHAT_RETRY_MAX_DELAY_MS];
    for (const [attempt, delay] of delays.entries()) {
      ctx.status('error');
      await advance(delay - 1);
      expect(ctx.chat.connect).toHaveBeenCalledTimes(1 + attempt);
      await advance(1);
      expect(ctx.chat.connect).toHaveBeenCalledTimes(2 + attempt);
    }
  });

  it('starts over after the link connects, and never retries an authError', async () => {
    const ctx = setup();
    await openPage(ctx);
    ctx.status('error');
    await advance(CHAT_RETRY_DELAYS_MS[0]!);
    ctx.status('connected');
    ctx.status('error');
    await advance(CHAT_RETRY_DELAYS_MS[0]!);
    expect(ctx.chat.connect).toHaveBeenCalledTimes(3);

    ctx.status('authError');
    await advance(10 * CHAT_RETRY_MAX_DELAY_MS);
    expect(ctx.chat.connect).toHaveBeenCalledTimes(3);
  });

  it('ignores statuses of channels it does not track, and stops on teardown', async () => {
    const ctx = setup();
    ctx.status('error');
    await advance(CHAT_RETRY_MAX_DELAY_MS);
    expect(ctx.chat.connect).not.toHaveBeenCalled();

    await openPage(ctx);
    ctx.leave();
    ctx.status('error');
    await advance(IDLE_TEARDOWN_MS + CHAT_RETRY_MAX_DELAY_MS);
    // The retries before the teardown, none after it.
    const calls = ctx.chat.connect.mock.calls.length;
    await advance(10 * CHAT_RETRY_MAX_DELAY_MS);
    expect(ctx.chat.connect).toHaveBeenCalledTimes(calls);
  });

  it('does nothing once stopped (graceful shutdown)', async () => {
    const ctx = setup();
    await openPage(ctx);
    ctx.status('error');
    ctx.leave();
    ctx.lifecycle.stop();
    await advance(IDLE_TEARDOWN_MS + CHAT_RETRY_MAX_DELAY_MS);
    expect(ctx.chat.connect).toHaveBeenCalledOnce();
    expect(ctx.chat.disconnect).not.toHaveBeenCalled();
    await ctx.lifecycle.pageOpened(CHANNEL);
    expect(ctx.chat.connect).toHaveBeenCalledOnce();
  });
});
