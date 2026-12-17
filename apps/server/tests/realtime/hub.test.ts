// RealtimeHub with fake sockets: per-channel caps, heartbeat, token rotation race, slow readers.
import { EventEmitter } from 'node:events';
import type { WebSocket } from '@fastify/websocket';
import { describe, expect, it } from 'vitest';
import { ChannelEvents } from '../../src/realtime/channel-events';
import {
  MAX_CLIENTS,
  OVERLAY_TOKEN_ROTATED_CLOSE,
  RealtimeHub,
  TOO_MANY_CONNECTIONS_CLOSE,
} from '../../src/realtime/hub';

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  sent: { type: string }[] = [];
  closedWith: number | null = null;
  terminated = false;
  pings = 0;
  send(data: string) {
    this.sent.push(JSON.parse(data) as { type: string });
  }
  close(code: number) {
    this.closedWith = code;
    this.readyState = 3;
    this.emit('close', code);
  }
  terminate() {
    this.terminated = true;
    this.readyState = 3;
    this.emit('close', 1006);
  }
  ping() {
    this.pings += 1;
  }
}

function setup() {
  const channelEvents = new ChannelEvents();
  let now = 1000;
  let releaseContext: () => void = () => {};
  let holdContext = false;
  const errors: unknown[] = [];
  const hub = new RealtimeHub({
    channelEvents,
    getState: () => undefined,
    loadContext: () =>
      new Promise((resolve) => {
        const context = {
          overlay: { layout: 'full' as const, soundEnabled: true },
          resumable: null,
        };
        if (holdContext) releaseContext = () => resolve(context);
        else resolve(context);
      }),
    now: () => now,
    onError: (_channel, error) => errors.push(error),
  });
  return {
    hub,
    channelEvents,
    errors,
    setNow: (value: number) => (now = value),
    hold: () => (holdContext = true),
    release: () => {
      holdContext = false;
      releaseContext();
    },
    socket: () => new FakeSocket(),
  };
}

const asWs = (socket: FakeSocket) => socket as unknown as WebSocket;

describe('RealtimeHub', () => {
  it('sends the snapshot, then broadcasts the channel events', async () => {
    const { hub, channelEvents, socket } = setup();
    const overlay = socket();
    await hub.connect('c1', 'overlay', asWs(overlay));
    channelEvents.publishEvents('c1', [{ type: 'goal.reached', level: 1 }]);
    channelEvents.publishEvents('c2', [{ type: 'goal.reached', level: 2 }]);
    expect(overlay.sent.map((m) => m.type)).toEqual(['state.snapshot', 'goal.reached']);
  });

  it('refuses sockets beyond the per-channel cap', async () => {
    const { hub, socket } = setup();
    for (let i = 0; i < MAX_CLIENTS.dashboard; i++)
      await hub.connect('c1', 'dashboard', asWs(socket()));
    const extra = socket();
    await hub.connect('c1', 'dashboard', asWs(extra));
    expect(extra.closedWith).toBe(TOO_MANY_CONNECTIONS_CLOSE);
    expect(hub.clientCount('c1', 'dashboard')).toBe(MAX_CLIENTS.dashboard);
    // Overlays have their own budget.
    await hub.connect('c1', 'overlay', asWs(socket()));
    expect(hub.clientCount('c1', 'overlay')).toBe(1);
  });

  it('drops sockets that miss a heartbeat and keeps the ones that answer', async () => {
    const { hub, socket } = setup();
    const [alive, dead] = [socket(), socket()];
    await hub.connect('c1', 'overlay', asWs(alive));
    await hub.connect('c1', 'overlay', asWs(dead));

    hub.sweep();
    expect([alive.pings, dead.pings]).toEqual([1, 1]);
    alive.emit('pong');
    hub.sweep();
    expect(dead.terminated).toBe(true);
    expect(alive.terminated).toBe(false);
    expect(hub.clientCount('c1')).toBe(1);
  });

  it('closes an overlay let in with the old token while it was being rotated', async () => {
    const { hub, channelEvents, socket, hold, release, setNow } = setup();
    hold();
    const overlay = socket();
    const joining = hub.connect('c1', 'overlay', asWs(overlay), 1000);
    setNow(2000);
    channelEvents.notify('c1', { type: 'overlay.tokenRotated' });
    release();
    await joining;
    expect(overlay.closedWith).toBe(OVERLAY_TOKEN_ROTATED_CLOSE);
    expect(hub.clientCount('c1')).toBe(0);

    // One authorized after the rotation (with the new token) gets in.
    const fresh = socket();
    await hub.connect('c1', 'overlay', asWs(fresh), 3000);
    expect(fresh.sent.map((m) => m.type)).toEqual(['state.snapshot']);
  });

  it('drops a socket too far behind on reading, and reports socket errors', async () => {
    const { hub, channelEvents, errors, socket } = setup();
    const slow = socket();
    await hub.connect('c1', 'overlay', asWs(slow));
    slow.bufferedAmount = 2 * 1024 * 1024;
    channelEvents.publishEvents('c1', [{ type: 'goal.reached', level: 1 }]);
    expect(slow.terminated).toBe(true);

    const failing = socket();
    await hub.connect('c1', 'overlay', asWs(failing));
    failing.emit('error', new Error('ECONNRESET'));
    expect(errors).toEqual([new Error('ECONNRESET')]);
  });
});
