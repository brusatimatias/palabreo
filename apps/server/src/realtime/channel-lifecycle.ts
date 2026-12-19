// On-demand chat subscriptions (§12): the one place that decides when a channel's chat is
// listened to. A channel connects when its game page opens or a game starts, and is torn down
// (chat unsubscribed, idle game dropped, hub entry forgotten) once it has had no game running
// and no game page connected for IDLE_TEARDOWN_MS. A chat link that failed is retried on its own
// while the channel stays active.
import type { ConnectionStatus } from '@palabreo/shared';
import type { ChatService } from '../adapters/chat-service';
import type { ConnectedChannel } from '../adapters/types';
import { type GameEngine, isGameRunning } from '../engine';
import type { ChannelEvents } from './channel-events';
import type { RealtimeHub } from './hub';

/** No game and no game page for this long: the channel's chat is unsubscribed (§12). */
export const IDLE_TEARDOWN_MS = 5 * 60_000;

/** Waits before each new attempt after a chat link failed, then every CHAT_RETRY_MAX_DELAY_MS. */
export const CHAT_RETRY_DELAYS_MS: readonly number[] = [5_000, 15_000, 30_000];
export const CHAT_RETRY_MAX_DELAY_MS = 60_000;

export type LifecycleTimer = { cancel(): void };

export type ChannelLifecycleOptions = {
  chat: Pick<ChatService, 'connect' | 'disconnect'>;
  engine: Pick<GameEngine, 'getState' | 'release'>;
  hub: Pick<RealtimeHub, 'clientCount' | 'onChannelEmptied' | 'forgetChannel'>;
  channelEvents: ChannelEvents;
  onError: (channelId: string, error: unknown) => void;
  /**
   * Called at teardown, with the game known to be idle and no page connected: whatever else
   * the channel holds in memory goes too (a room's players, §13.3).
   */
  onTeardown?: (channel: ConnectedChannel) => void;
  setTimer?: (callback: () => void, delayMs: number) => LifecycleTimer;
};

type TrackedChannel = {
  channel: ConnectedChannel;
  idle: LifecycleTimer | null;
  retry: LifecycleTimer | null;
  /** Failed attempts in a row, for the retry delay. */
  failures: number;
  /** Whether a game was running at the last game change. */
  running: boolean;
};

const defaultSetTimer = (callback: () => void, delayMs: number): LifecycleTimer => {
  const handle = setTimeout(callback, delayMs);
  handle.unref();
  return { cancel: () => clearTimeout(handle) };
};

export class ChannelLifecycle {
  private readonly channels = new Map<string, TrackedChannel>();
  /** Teardowns in flight: a page opening meanwhile connects only after the unsubscribe. */
  private readonly closing = new Map<string, Promise<void>>();
  private readonly options: ChannelLifecycleOptions;
  private readonly setTimer: NonNullable<ChannelLifecycleOptions['setTimer']>;
  private stopped = false;

  constructor(options: ChannelLifecycleOptions) {
    this.options = options;
    this.setTimer = options.setTimer ?? defaultSetTimer;
    options.hub.onChannelEmptied((channelId) => this.onEmptied(channelId));
    options.channelEvents.subscribe((channelId) => this.onGameChanged(channelId));
  }

  /** Channels whose chat is listened to (or being connected). */
  isTracked(channelId: string): boolean {
    return this.channels.has(channelId);
  }

  /**
   * A game page is opening (before the WebSocket upgrade): connect the chat, a no-op when it
   * already is. The idle countdown restarts, so an upgrade that never completes still ends in
   * a teardown; once the socket joins, the countdown finds it and leaves the channel alone.
   */
  pageOpened(channel: ConnectedChannel): Promise<void> {
    if (this.stopped) return Promise.resolve();
    const tracked = this.channels.get(channel.channelId) ?? {
      channel,
      idle: null,
      retry: null,
      failures: 0,
      running: this.gameRunning(channel.channelId),
    };
    tracked.channel = channel;
    this.channels.set(channel.channelId, tracked);
    this.armIdle(channel.channelId, tracked);
    return this.connect(tracked);
  }

  /** The chat link changed: a failure is retried while the channel is active. */
  statusChanged(channelId: string, status: ConnectionStatus): void {
    const tracked = this.channels.get(channelId);
    if (!tracked || this.stopped) return;
    if (status === 'connected') {
      tracked.failures = 0;
      cancel(tracked, 'retry');
      return;
    }
    // authError needs the streamer to log in again (§8): retrying can't fix it.
    if (status !== 'error' || tracked.retry) return;
    const delay = CHAT_RETRY_DELAYS_MS[tracked.failures] ?? CHAT_RETRY_MAX_DELAY_MS;
    tracked.failures += 1;
    tracked.retry = this.setTimer(() => {
      tracked.retry = null;
      if (this.channels.get(channelId) === tracked && !this.stopped) void this.connect(tracked);
    }, delay);
  }

  /** Graceful shutdown: no more timers or teardowns (the shutdown closes everything itself). */
  stop(): void {
    this.stopped = true;
    for (const tracked of this.channels.values()) {
      cancel(tracked, 'idle');
      cancel(tracked, 'retry');
    }
  }

  private onEmptied(channelId: string): void {
    const tracked = this.channels.get(channelId);
    if (!tracked || this.stopped) return;
    if (!this.gameRunning(channelId)) this.armIdle(channelId, tracked);
  }

  /** Any game event or reset: a running game holds the channel, an ended one may free it. */
  private onGameChanged(channelId: string): void {
    const tracked = this.channels.get(channelId);
    if (!tracked || this.stopped) return;
    const wasRunning = tracked.running;
    tracked.running = this.gameRunning(channelId);
    if (tracked.running) {
      cancel(tracked, 'idle');
      // A game started: make sure the chat is listened to (retries a failed link at once).
      if (!wasRunning) void this.connect(tracked);
      return;
    }
    if (!tracked.idle && this.options.hub.clientCount(channelId) === 0) {
      this.armIdle(channelId, tracked);
    }
  }

  private armIdle(channelId: string, tracked: TrackedChannel): void {
    cancel(tracked, 'idle');
    tracked.idle = this.setTimer(() => {
      tracked.idle = null;
      if (this.channels.get(channelId) !== tracked || this.stopped) return;
      // Both conditions are checked again: a page or a game may have come back meanwhile.
      if (this.gameRunning(channelId) || this.options.hub.clientCount(channelId) > 0) return;
      void this.teardown(channelId, tracked);
    }, IDLE_TEARDOWN_MS);
  }

  private connect(tracked: TrackedChannel): Promise<void> {
    const { channel } = tracked;
    const pending = this.closing.get(channel.channelId);
    const open = () => this.options.chat.connect(channel);
    return pending ? pending.then(open) : open();
  }

  private async teardown(channelId: string, tracked: TrackedChannel): Promise<void> {
    this.channels.delete(channelId);
    cancel(tracked, 'retry');
    // Synchronously, while the game is known to be idle: chat no longer has anything to reach.
    this.options.engine.release(channelId);
    this.options.onTeardown?.(tracked.channel);
    const closing = this.options.chat
      .disconnect(channelId, tracked.channel.platform)
      .catch((error: unknown) => this.options.onError(channelId, error));
    this.closing.set(channelId, closing);
    await closing;
    if (this.closing.get(channelId) === closing) this.closing.delete(channelId);
    // A page that opened during the unsubscribe keeps the channel's status.
    if (!this.channels.has(channelId)) this.options.hub.forgetChannel(channelId);
  }

  private gameRunning(channelId: string): boolean {
    const state = this.options.engine.getState(channelId);
    return state !== undefined && isGameRunning(state);
  }
}

function cancel(tracked: TrackedChannel, timer: 'idle' | 'retry'): void {
  tracked[timer]?.cancel();
  tracked[timer] = null;
}
