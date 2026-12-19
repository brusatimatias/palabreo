// RealtimeHub with fake sockets: per-channel cap, heartbeat, closes during the snapshot, slow readers.
import { EventEmitter } from 'node:events';
import type { WebSocket } from '@fastify/websocket';
import { describe, expect, it, vi } from 'vitest';
import { ChannelEvents } from '../../src/realtime/channel-events';
import { MAX_CLIENTS, RealtimeHub, TOO_MANY_CONNECTIONS_CLOSE } from '../../src/realtime/hub';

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
  const players = [{ id: 'p1', name: 'Juli', isHost: true, online: true }];
  let releaseContext: () => void = () => {};
  let holdContext = false;
  const errors: unknown[] = [];
  const hub = new RealtimeHub({
    channelEvents,
    getState: () => undefined,
    loadContext: () =>
      new Promise((resolve) => {
        const context = { soundEnabled: true, resumable: null };
        if (holdContext) releaseContext = () => resolve(context);
        else resolve(context);
      }),
    roomPlayers: (channelId) => (channelId === 'room' ? players : []),
    now: () => 1000,
    onError: (_channel, error) => errors.push(error),
  });
  return {
    hub,
    players,
    channelEvents,
    errors,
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
    const dashboard = socket();
    await hub.connect('c1', asWs(dashboard));
    channelEvents.publishEvents('c1', [{ type: 'goal.reached', level: 1 }]);
    channelEvents.publishEvents('c2', [{ type: 'goal.reached', level: 2 }]);
    expect(dashboard.sent.map((m) => m.type)).toEqual(['state.snapshot', 'goal.reached']);
  });

  it('refuses sockets beyond the per-channel cap', async () => {
    const { hub, socket } = setup();
    for (let i = 0; i < MAX_CLIENTS; i++) await hub.connect('c1', asWs(socket()));
    const extra = socket();
    await hub.connect('c1', asWs(extra));
    expect(extra.closedWith).toBe(TOO_MANY_CONNECTIONS_CLOSE);
    expect(hub.clientCount('c1')).toBe(MAX_CLIENTS);
    // Another channel has its own budget.
    await hub.connect('c2', asWs(socket()));
    expect(hub.clientCount('c2')).toBe(1);
  });

  it('drops sockets that miss a heartbeat and keeps the ones that answer', async () => {
    const { hub, socket } = setup();
    const [alive, dead] = [socket(), socket()];
    await hub.connect('c1', asWs(alive));
    await hub.connect('c1', asWs(dead));

    hub.sweep();
    expect([alive.pings, dead.pings]).toEqual([1, 1]);
    alive.emit('pong');
    hub.sweep();
    expect(dead.terminated).toBe(true);
    expect(alive.terminated).toBe(false);
    expect(hub.clientCount('c1')).toBe(1);
  });

  it('never adds a socket that closed while its snapshot was loading', async () => {
    const { hub, socket, hold, release } = setup();
    hold();
    const leaving = socket();
    const joining = hub.connect('c1', asWs(leaving));
    leaving.close(1001);
    release();
    await joining;
    expect(leaving.sent).toEqual([]);
    expect(hub.clientCount('c1')).toBe(0);
  });

  it('drops a socket too far behind on reading, and reports socket errors', async () => {
    const { hub, channelEvents, errors, socket } = setup();
    const slow = socket();
    await hub.connect('c1', asWs(slow));
    slow.bufferedAmount = 2 * 1024 * 1024;
    channelEvents.publishEvents('c1', [{ type: 'goal.reached', level: 1 }]);
    expect(slow.terminated).toBe(true);

    const failing = socket();
    await hub.connect('c1', asWs(failing));
    failing.emit('error', new Error('ECONNRESET'));
    expect(errors).toEqual([new Error('ECONNRESET')]);
  });

  it('reports a channel emptied only when its last socket closes (§12)', async () => {
    const { hub, socket } = setup();
    const emptied: string[] = [];
    hub.onChannelEmptied((channelId) => emptied.push(channelId));
    const first = socket();
    const second = socket();
    await hub.connect('c1', asWs(first));
    await hub.connect('c1', asWs(second));

    first.close(1001);
    expect(emptied).toEqual([]);
    second.terminate();
    expect(emptied).toEqual(['c1']);
  });

  it('forgets the status of a channel without sockets only', async () => {
    const { hub, socket } = setup();
    hub.setConnectionStatus('c1', 'connected');
    const page = socket();
    await hub.connect('c1', asWs(page));
    hub.forgetChannel('c1');
    expect(hub.connectionStatus('c1')).toBe('connected');

    page.close(1001);
    hub.forgetChannel('c1');
    expect(hub.connectionStatus('c1')).toBe('disconnected');
  });

  it('announces a restart to every connected channel before closing them', async () => {
    const { hub, socket } = setup();
    const one = socket();
    const two = socket();
    await hub.connect('c1', asWs(one));
    await hub.connect('c2', asWs(two));
    hub.announceRestart();
    hub.closeAll();

    for (const page of [one, two]) {
      expect(page.sent.at(-1)).toEqual({ type: 'connection.status', status: 'restarting' });
      expect(page.closedWith).toBe(1001);
    }
  });

  describe('room sockets (§13)', () => {
    it('greets a room socket with the room snapshot: players, no sound', async () => {
      const { hub, socket } = setup();
      const player = socket();
      await hub.connect('room', asWs(player), 'room');
      expect(player.sent).toEqual([
        expect.objectContaining({
          type: 'state.snapshot',
          connection: 'connected',
          players: [{ id: 'p1', name: 'Juli', isHost: true, online: true }],
        }),
      ]);
      expect(player.sent[0]).not.toHaveProperty('soundEnabled');
    });

    it('lets a room have more sockets than the game page cap', async () => {
      const { hub, socket } = setup();
      const players = Array.from({ length: MAX_CLIENTS + 3 }, () => socket());
      for (const player of players) await hub.connect('room', asWs(player), 'room');
      expect(hub.clientCount('room')).toBe(MAX_CLIENTS + 3);
      expect(players.every((player) => player.closedWith === null)).toBe(true);
    });

    it('only tells a room about a restart, never the chat link', async () => {
      const { hub, socket } = setup();
      const player = socket();
      await hub.connect('room', asWs(player), 'room');
      hub.setConnectionStatus('room', 'connecting');
      hub.setConnectionStatus('room', 'connected');
      hub.setConnectionStatus('room', 'error');
      expect(player.sent.map((m) => m.type)).toEqual(['state.snapshot']);

      hub.announceRestart();
      expect(player.sent.at(-1)).toEqual({ type: 'connection.status', status: 'restarting' });
    });

    it('broadcasts the current player list', async () => {
      const { hub, players, socket } = setup();
      const player = socket();
      await hub.connect('room', asWs(player), 'room');
      players.push({ id: 'p2', name: 'Tomi', isHost: false, online: false });
      hub.broadcastRoomPlayers('room');
      expect(player.sent.at(-1)).toEqual({ type: 'room.players', players });
    });

    it('pushes each kind of page its own snapshot on a reset', async () => {
      const { hub, channelEvents, socket } = setup();
      const page = socket();
      const player = socket();
      await hub.connect('room', asWs(page));
      await hub.connect('room', asWs(player), 'room');
      channelEvents.notify('room', { type: 'game.reset' });
      await vi.waitFor(() => expect(player.sent).toHaveLength(2));
      expect(page.sent.at(-1)).toMatchObject({ type: 'state.snapshot', soundEnabled: true });
      expect(page.sent.at(-1)).not.toHaveProperty('players');
      expect(player.sent.at(-1)).toHaveProperty('players');
      expect(player.sent.at(-1)).not.toHaveProperty('soundEnabled');
    });
  });
});
