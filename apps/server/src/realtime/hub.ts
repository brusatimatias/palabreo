// WebSocket hub (§5.3): the overlay and dashboard sockets of every channel. Game events from
// the engine are broadcast as they come; settings changes and game resets push a fresh
// `state.snapshot`; a rotated overlay token closes the overlays opened with the old one.
import { type ConnectionStatus, OVERLAY_CLOSE_CODES, type ServerMessage } from '@palabreo/shared';
import type { WebSocket } from '@fastify/websocket';
import type { GameState } from '../engine';
import type { ChannelEvents, ChannelMessage } from './channel-events';
import { buildSnapshot, type SnapshotContext, type StateSnapshot } from './snapshot';

export type ClientKind = 'overlay' | 'dashboard';

/** Close code sent to overlays whose token was regenerated (§8). */
export const OVERLAY_TOKEN_ROTATED_CLOSE = OVERLAY_CLOSE_CODES.tokenRotated;
/** Close code when a channel already has as many sockets of that kind as allowed. */
export const TOO_MANY_CONNECTIONS_CLOSE = 1013;

/** Sockets per channel: a few OBS scenes and browser tabs, never a flood. */
export const MAX_CLIENTS: Readonly<Record<ClientKind, number>> = { overlay: 10, dashboard: 5 };

/** Every so often each socket is pinged; one that didn't answer the previous ping is dropped. */
export const HEARTBEAT_MS = 30_000;

/** A socket this far behind on reading (OBS frozen, network stalled) is dropped. */
const MAX_BUFFERED_BYTES = 1024 * 1024;

type Client = { kind: ClientKind; socket: WebSocket; alive: boolean };

/** The part of a snapshot that comes from the database (settings, saved game). */
export type StoredContext = Pick<SnapshotContext, 'overlay' | 'resumable'>;

export type HubOptions = {
  channelEvents: ChannelEvents;
  /** The channel's game in memory, read synchronously when a snapshot is composed. */
  getState: (channelId: string) => GameState | undefined;
  loadContext: (channelId: string, state: GameState | undefined) => Promise<StoredContext>;
  now: () => number;
  onError: (channelId: string, error: unknown) => void;
};

export class RealtimeHub {
  private readonly clients = new Map<string, Set<Client>>();
  private readonly connections = new Map<string, ConnectionStatus>();
  /** When each channel's overlay token was last rotated. */
  private readonly rotatedAt = new Map<string, number>();
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private readonly getState: HubOptions['getState'];
  private readonly loadContext: HubOptions['loadContext'];
  private readonly now: HubOptions['now'];
  private readonly onError: HubOptions['onError'];

  constructor({ channelEvents, getState, loadContext, now, onError }: HubOptions) {
    this.getState = getState;
    this.loadContext = loadContext;
    this.now = now;
    this.onError = onError;
    channelEvents.subscribe((channelId, message) => this.onChannelMessage(channelId, message));
  }

  /**
   * Registers a socket: sends the snapshot first, then it receives every later event. After the
   * database reads, the game state is read, sent and the socket joins in one synchronous step,
   * so no event can fall in between or arrive twice.
   */
  async connect(
    channelId: string,
    kind: ClientKind,
    socket: WebSocket,
    /** When the socket's credential was checked (for overlays, against token rotation). */
    authorizedAt: number = this.now(),
  ): Promise<void> {
    socket.on('error', (error) => this.onError(channelId, error));
    const context = await this.loadContext(channelId, this.getState(channelId));
    if (socket.readyState !== socket.OPEN) return;
    // The token was rotated while this overlay was being let in: it used the old one.
    if (kind === 'overlay' && (this.rotatedAt.get(channelId) ?? -1) >= authorizedAt) {
      socket.close(OVERLAY_TOKEN_ROTATED_CLOSE, 'overlay token rotated');
      return;
    }
    if (this.clientCount(channelId, kind) >= MAX_CLIENTS[kind]) {
      socket.close(TOO_MANY_CONNECTIONS_CLOSE, 'too many connections');
      return;
    }
    send(socket, this.compose(channelId, context));
    const client: Client = { kind, socket, alive: true };
    socket.on('pong', () => (client.alive = true));
    const channel = this.clients.get(channelId) ?? new Set<Client>();
    channel.add(client);
    this.clients.set(channelId, channel);
    socket.on('close', () => {
      channel.delete(client);
      if (channel.size === 0) this.clients.delete(channelId);
    });
  }

  /** Sends a message to one socket (pong, command.rejected). */
  reply(socket: WebSocket, message: ServerMessage): void {
    send(socket, message);
  }

  connectionStatus(channelId: string): ConnectionStatus {
    return this.connections.get(channelId) ?? 'disconnected';
  }

  /** State of the link with the chat platform, shown on the dashboard (§7.9). */
  setConnectionStatus(channelId: string, status: ConnectionStatus): void {
    if (this.connections.get(channelId) === status) return;
    this.connections.set(channelId, status);
    this.broadcast(channelId, { type: 'connection.status', status });
  }

  clientCount(channelId: string, kind?: ClientKind): number {
    const channel = this.clients.get(channelId);
    if (!channel) return 0;
    return [...channel].filter((client) => !kind || client.kind === kind).length;
  }

  /** Starts pinging sockets so dead ones (OBS closed without a goodbye) are dropped. */
  startHeartbeat(): void {
    if (this.heartbeat) return;
    this.heartbeat = setInterval(() => this.sweep(), HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  /** One heartbeat: drops sockets that missed the last ping and pings the rest. */
  sweep(): void {
    for (const channel of this.clients.values()) {
      for (const client of channel) {
        if (!client.alive) {
          client.socket.terminate();
          continue;
        }
        client.alive = false;
        client.socket.ping();
      }
    }
  }

  /** Closes every socket (graceful shutdown). */
  closeAll(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    for (const channel of this.clients.values()) {
      for (const { socket } of channel) socket.close(1001, 'server shutting down');
    }
    this.clients.clear();
  }

  private onChannelMessage(channelId: string, message: ChannelMessage): void {
    if (message.kind === 'events') {
      for (const event of message.events) this.broadcast(channelId, event);
      return;
    }
    switch (message.notice.type) {
      case 'settings.changed':
      case 'game.reset':
        this.pushSnapshot(channelId);
        return;
      case 'overlay.tokenRotated':
        this.rotatedAt.set(channelId, this.now());
        for (const client of this.clients.get(channelId) ?? []) {
          if (client.kind === 'overlay') {
            client.socket.close(OVERLAY_TOKEN_ROTATED_CLOSE, 'overlay token rotated');
          }
        }
        return;
    }
  }

  private broadcast(channelId: string, message: ServerMessage): void {
    for (const { socket } of this.clients.get(channelId) ?? []) send(socket, message);
  }

  private pushSnapshot(channelId: string): void {
    if (!this.clients.has(channelId)) return;
    this.loadContext(channelId, this.getState(channelId))
      .then((context) => this.broadcast(channelId, this.compose(channelId, context)))
      .catch((error: unknown) => this.onError(channelId, error));
  }

  /** The snapshot from the current game state; synchronous on purpose (see connect). */
  private compose(channelId: string, context: StoredContext): StateSnapshot {
    return buildSnapshot(this.getState(channelId), {
      ...context,
      connection: this.connectionStatus(channelId),
      serverNow: this.now(),
    });
  }
}

function send(socket: WebSocket, message: ServerMessage): void {
  if (socket.readyState !== socket.OPEN) return;
  if (socket.bufferedAmount > MAX_BUFFERED_BYTES) {
    socket.terminate();
    return;
  }
  socket.send(JSON.stringify(message));
}
