import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PING_INTERVAL_MS,
  ROOM_KICKED_CLOSE,
  ROOM_REPLACED_CLOSE,
  type RoomClientMessage,
  type RoomServerMessage,
  roomServerMessageSchema,
} from '@palabreo/shared';
import {
  dashboardSocketUrl,
  roomSocketUrl,
  GameSocket,
  RECONNECT_MAX_MS,
  reconnectDelay,
  SILENCE_LIMIT_MS,
  type SocketStatus,
} from '../../src/realtime/socket';
import { snapshot } from '../game/messages';

/** A WebSocket stand-in the test drives by hand. */
class FakeSocket {
  readyState: WebSocket['readyState'] = WebSocket.CONNECTING;
  sent: string[] = [];
  closedWith: number | null = null;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  send(data: string) {
    this.sent.push(data);
  }
  close(code = 1000) {
    this.closedWith = code;
  }
  open() {
    this.readyState = WebSocket.OPEN;
    this.onopen?.(new Event('open'));
  }
  receive(data: unknown) {
    this.onmessage?.({
      data: typeof data === 'string' ? data : JSON.stringify(data),
    } as MessageEvent);
  }
  drop(code: number) {
    this.readyState = WebSocket.CLOSED;
    this.onclose?.({ code } as CloseEvent);
  }
}

describe('reconnectDelay', () => {
  it('doubles from 1 s up to 30 s, with ±20 % jitter', () => {
    const middle = () => 0.5;
    expect([0, 1, 2, 3, 4, 5, 6].map((attempt) => reconnectDelay(attempt, middle))).toEqual([
      1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000,
    ]);
    expect(reconnectDelay(0, () => 0)).toBe(800);
    expect(reconnectDelay(0, () => 1)).toBe(1_200);
    expect(reconnectDelay(10, () => 1)).toBe(RECONNECT_MAX_MS);
  });
});

describe('dashboardSocketUrl', () => {
  it('uses the page origin', () => {
    expect(dashboardSocketUrl({ protocol: 'https:', host: 'palabreo.app' })).toBe(
      'wss://palabreo.app/ws/dashboard',
    );
    expect(dashboardSocketUrl({ protocol: 'http:', host: 'localhost:5173' })).toBe(
      'ws://localhost:5173/ws/dashboard',
    );
  });
});

describe('GameSocket', () => {
  let sockets: FakeSocket[];
  let statuses: SocketStatus[];
  let received: string[];
  let socket: GameSocket;

  const current = () => sockets.at(-1)!;

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    statuses = [];
    received = [];
    socket = new GameSocket({
      url: 'ws://test/ws/dashboard',
      onMessage: (message) => received.push(message.type),
      onStatus: (status) => statuses.push(status),
      createSocket: () => {
        const fake = new FakeSocket();
        sockets.push(fake);
        return fake;
      },
      now: () => Date.now(),
      random: () => 0.5,
    });
    socket.start();
  });

  afterEach(() => {
    socket.stop();
    vi.useRealTimers();
  });

  it('is open only once the server sends a valid message', () => {
    expect(statuses).toEqual(['connecting']);
    current().open();
    expect(statuses).toEqual(['connecting']);
    current().receive(snapshot());
    expect(statuses).toEqual(['connecting', 'open']);
    expect(received).toEqual(['state.snapshot']);
  });

  it('drops anything that is not a valid server message', () => {
    current().open();
    current().receive('not json');
    current().receive({ type: 'nope' });
    current().receive({ type: 'word.found', slotIndex: -1 });
    expect(received).toEqual([]);
    expect(statuses).toEqual(['connecting']);
  });

  it('reconnects with backoff after a lost connection', () => {
    current().open();
    current().receive(snapshot());
    current().drop(1006);
    expect(statuses.at(-1)).toBe('offline');
    expect(sockets).toHaveLength(1);

    vi.advanceTimersByTime(999);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);

    // Refused again: the wait doubles.
    current().drop(1006);
    vi.advanceTimersByTime(1_999);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);
  });

  it('resets the backoff only after the server answers', () => {
    current().drop(1006);
    vi.advanceTimersByTime(1_000);
    // Accepted and dropped without a message: still backing off.
    current().open();
    current().drop(1013);
    vi.advanceTimersByTime(1_999);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);

    current().open();
    current().receive(snapshot());
    expect(statuses.at(-1)).toBe('open');
    current().drop(1006);
    vi.advanceTimersByTime(1_000);
    expect(sockets).toHaveLength(4);
  });

  it.each([1000, 1008, 4001, 4004])('keeps reconnecting after close code %i', (code) => {
    current().open();
    current().receive(snapshot());
    current().drop(code);
    expect(statuses.at(-1)).toBe('offline');
    vi.advanceTimersByTime(RECONNECT_MAX_MS);
    expect(sockets).toHaveLength(2);
  });

  it('pings while the server keeps talking', () => {
    current().open();
    current().receive(snapshot());
    vi.advanceTimersByTime(PING_INTERVAL_MS);
    expect(current().sent).toEqual([JSON.stringify({ type: 'ping' })]);
  });

  it('replaces a silent connection', () => {
    current().open();
    current().receive(snapshot());
    vi.advanceTimersByTime(SILENCE_LIMIT_MS + PING_INTERVAL_MS);
    expect(sockets[0]!.closedWith).toBe(4000);
    expect(statuses.at(-1)).toBe('offline');
    vi.advanceTimersByTime(1_000);
    expect(sockets).toHaveLength(2);
  });

  it('never reconnects after stop', () => {
    const first = current();
    first.open();
    socket.stop();
    expect(first.closedWith).toBe(1000);
    first.drop(1006);
    vi.advanceTimersByTime(RECONNECT_MAX_MS * 2);
    expect(sockets).toHaveLength(1);
  });

  it('sends commands only while the socket is open', () => {
    expect(socket.send({ type: 'game.pause' })).toBe(false);
    current().open();
    expect(socket.send({ type: 'game.pause' })).toBe(true);
    expect(current().sent).toEqual([JSON.stringify({ type: 'game.pause' })]);
    current().drop(1006);
    expect(socket.send({ type: 'game.resume' })).toBe(false);
  });
});

describe('GameSocket on a room (§13.6)', () => {
  let sockets: FakeSocket[];
  const current = () => sockets.at(-1)!;

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
  });
  afterEach(() => vi.useRealTimers());

  function roomSocket(onFinalClose = vi.fn()) {
    const received: string[] = [];
    const statuses: SocketStatus[] = [];
    const socket = new GameSocket<RoomServerMessage, RoomClientMessage>({
      url: roomSocketUrl('K7Q2M9XD', { protocol: 'https:', host: 'palabreo.app' }),
      schema: roomServerMessageSchema,
      onMessage: (message) => received.push(message.type),
      onStatus: (status) => statuses.push(status),
      finalCloseCodes: [ROOM_KICKED_CLOSE, ROOM_REPLACED_CLOSE],
      onFinalClose,
      createSocket: (url) => {
        expect(url).toBe('wss://palabreo.app/ws/room/K7Q2M9XD');
        const fake = new FakeSocket();
        sockets.push(fake);
        return fake;
      },
      random: () => 0.5,
    });
    socket.start();
    return { socket, received, statuses, onFinalClose };
  }

  const roomSnapshot = () => ({ ...snapshot(), soundEnabled: undefined, players: [] });

  it('validates with its own schema: the room snapshot and room.players', () => {
    const { socket, received } = roomSocket();
    current().open();
    current().receive(snapshot());
    current().receive(roomSnapshot());
    current().receive({ type: 'room.players', players: [] });
    expect(received).toEqual(['state.snapshot', 'room.players']);
    expect(socket.send({ type: 'guess', text: 'sol' })).toBe(true);
    expect(current().sent).toEqual([JSON.stringify({ type: 'guess', text: 'sol' })]);
    socket.stop();
  });

  it.each([ROOM_KICKED_CLOSE, ROOM_REPLACED_CLOSE])(
    'stops for good on close code %i instead of reconnecting',
    (code) => {
      const { onFinalClose, statuses } = roomSocket();
      current().open();
      current().receive(roomSnapshot());
      current().drop(code);
      expect(onFinalClose).toHaveBeenCalledWith(code);
      expect(statuses.at(-1)).toBe('open');
      vi.advanceTimersByTime(60_000);
      expect(sockets).toHaveLength(1);
    },
  );

  it('still reconnects after any other close', () => {
    const { socket, onFinalClose } = roomSocket();
    current().open();
    current().drop(1006);
    vi.advanceTimersByTime(1_000);
    expect(sockets).toHaveLength(2);
    expect(onFinalClose).not.toHaveBeenCalled();
    socket.stop();
  });
});
