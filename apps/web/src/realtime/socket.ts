// Game WebSocket client of the game page and the room page (§5.3): connects, validates every
// message with Zod, pings, and reconnects with exponential backoff (1 s → 30 s, with jitter so
// many clients don't return at once).
import {
  type DashboardClientMessage,
  PING_INTERVAL_MS,
  serverMessageSchema,
  type ServerMessage,
} from '@palabreo/shared';

export const RECONNECT_BASE_MS = 1_000;
export const RECONNECT_MAX_MS = 30_000;
/** With no message for this long the connection is considered dead and replaced. */
export const SILENCE_LIMIT_MS = PING_INTERVAL_MS * 2;

/**
 * `connecting` before the first message, `open` while messages flow, `offline` while
 * reconnecting after a loss.
 */
export type SocketStatus = 'connecting' | 'open' | 'offline';

/** Backoff before reconnect attempt `attempt` (0-based): doubles from 1 s, capped at 30 s. */
export function reconnectDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** attempt);
  return Math.round(Math.min(RECONNECT_MAX_MS, base * (0.8 + 0.4 * random())));
}

type PageLocation = Pick<Location, 'protocol' | 'host'>;

function socketUrl(path: string, location: PageLocation): string {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${location.host}${path}`;
}

/** The dashboard socket URL on the page's own origin (authorized by the session cookie). */
export function dashboardSocketUrl(location: PageLocation): string {
  return socketUrl('/ws/dashboard', location);
}

/** A room's socket URL on the page's own origin (authorized by the player's room cookie). */
export function roomSocketUrl(code: string, location: PageLocation): string {
  return socketUrl(`/ws/room/${code}`, location);
}

/** How a socket validates what it receives: one of the shared message schemas. */
type MessageSchema<M> = {
  safeParse(data: unknown): { success: true; data: M } | { success: false };
};

type SocketLike = Pick<WebSocket, 'send' | 'close' | 'readyState'> & {
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
};

export type GameSocketOptions<In = ServerMessage> = {
  url: string;
  /** What the server sends on this socket; the game page's messages by default. */
  schema?: MessageSchema<In>;
  onMessage: (message: In, receivedAt: number) => void;
  onStatus: (status: SocketStatus) => void;
  /**
   * Close codes after which reconnecting makes no sense (a room player kicked out, or the same
   * player's newer tab): the socket stops and reports the code instead.
   */
  finalCloseCodes?: readonly number[];
  onFinalClose?: (code: number) => void;
  createSocket?: (url: string) => SocketLike;
  now?: () => number;
  random?: () => number;
};

export class GameSocket<In = ServerMessage, Out extends { type: string } = DashboardClientMessage> {
  private socket: SocketLike | null = null;
  private attempt = 0;
  private stopped = false;
  /** True until the current socket delivers its first valid message. */
  private awaitingFirstMessage = false;
  private lastMessageAt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private readonly createSocket: (url: string) => SocketLike;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly schema: MessageSchema<In>;

  constructor(private readonly options: GameSocketOptions<In>) {
    // Without a schema the socket carries the game page's messages (In's default).
    this.schema = options.schema ?? (serverMessageSchema as unknown as MessageSchema<In>);
    this.createSocket = options.createSocket ?? ((url) => new WebSocket(url));
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
  }

  start(): void {
    this.stopped = false;
    this.options.onStatus('connecting');
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    this.detach()?.close(1000, 'client closed');
  }

  /** Sends a message; false when the socket isn't open (the message is dropped). */
  send(message: Out): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  private connect(): void {
    const socket = this.createSocket(this.options.url);
    this.socket = socket;
    this.lastMessageAt = this.now();
    this.awaitingFirstMessage = true;

    socket.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      let json: unknown;
      try {
        json = JSON.parse(event.data);
      } catch {
        return;
      }
      const parsed = this.schema.safeParse(json);
      if (!parsed.success) return;
      this.lastMessageAt = this.now();
      if (this.awaitingFirstMessage) {
        // The server answered (the snapshot comes first): only now is the connection really up,
        // so a server that accepts and drops sockets keeps backing off.
        this.awaitingFirstMessage = false;
        this.attempt = 0;
        this.options.onStatus('open');
      }
      this.options.onMessage(parsed.data, this.lastMessageAt);
    };

    // Keepalive starts once open: a socket stuck connecting is left to the browser's own
    // handshake timeout, which ends in a close event like any other failure.
    socket.onopen = () => {
      this.pingTimer = setInterval(() => this.keepAlive(), PING_INTERVAL_MS);
    };

    socket.onclose = (event) => {
      this.detach();
      this.clearTimers();
      if (this.stopped) return;
      if (this.options.finalCloseCodes?.includes(event.code)) {
        this.stopped = true;
        this.options.onFinalClose?.(event.code);
        return;
      }
      this.scheduleReconnect();
    };

    // An error is always followed by a close event, which does the work.
    socket.onerror = null;
  }

  private keepAlive(): void {
    const socket = this.socket;
    if (!socket) return;
    if (this.now() - this.lastMessageAt > SILENCE_LIMIT_MS) {
      // Half-open connection: closing it could wait for a handshake that never comes.
      this.detach();
      this.clearTimers();
      socket.close(4000, 'silent connection');
      this.scheduleReconnect();
      return;
    }
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'ping' }));
  }

  private scheduleReconnect(): void {
    this.options.onStatus('offline');
    const delay = reconnectDelay(this.attempt, this.random);
    this.attempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.stopped) this.connect();
    }, delay);
  }

  /** Forgets the current socket and its handlers; returns it so the caller can close it. */
  private detach(): SocketLike | null {
    const socket = this.socket;
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onclose = null;
      socket.onerror = null;
    }
    this.socket = null;
    return socket;
  }

  private clearTimers(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.pingTimer = null;
    this.reconnectTimer = null;
  }
}
