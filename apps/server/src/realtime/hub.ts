// WebSocket hub (§5.3): the dashboard sockets of every channel. Game events from the engine
// are broadcast as they come; settings changes and game resets push a fresh `state.snapshot`.
import type { ConnectionStatus, ServerMessage } from '@palabreo/shared';
import type { WebSocket } from '@fastify/websocket';
import type { GameState } from '../engine';
import type { ChannelEvents, ChannelMessage } from './channel-events';
import { buildSnapshot, type SnapshotContext, type StateSnapshot } from './snapshot';

/** Close code when a channel already has as many sockets as allowed. */
export const TOO_MANY_CONNECTIONS_CLOSE = 1013;

/** Sockets per channel: a few browser tabs, never a flood. */
export const MAX_CLIENTS = 5;

/** Every so often each socket is pinged; one that didn't answer the previous ping is dropped. */
export const HEARTBEAT_MS = 30_000;

/** A socket this far behind on reading (tab frozen, network stalled) is dropped. */
const MAX_BUFFERED_BYTES = 1024 * 1024;

type Client = { socket: WebSocket; alive: boolean };

/** The part of a snapshot that comes from the database (settings, saved game). */
export type StoredContext = Pick<SnapshotContext, 'soundEnabled' | 'resumable'>;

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
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private readonly emptiedListeners = new Set<(channelId: string) => void>();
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
  async connect(channelId: string, socket: WebSocket): Promise<void> {
    socket.on('error', (error) => this.onError(channelId, error));
    const context = await this.loadContext(channelId, this.getState(channelId));
    if (socket.readyState !== socket.OPEN) return;
    if (this.clientCount(channelId) >= MAX_CLIENTS) {
      socket.close(TOO_MANY_CONNECTIONS_CLOSE, 'too many connections');
      return;
    }
    send(socket, this.compose(channelId, context));
    const client: Client = { socket, alive: true };
    socket.on('pong', () => (client.alive = true));
    const channel = this.clients.get(channelId) ?? new Set<Client>();
    channel.add(client);
    this.clients.set(channelId, channel);
    socket.on('close', () => {
      if (!channel.delete(client) || channel.size > 0) return;
      // A later connect may already have made a new set for the channel.
      if (this.clients.get(channelId) === channel) this.clients.delete(channelId);
      if (this.clientCount(channelId) === 0) {
        for (const listener of this.emptiedListeners) listener(channelId);
      }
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

  /** Called when the last socket of a channel closes (the channel lifecycle, §12). */
  onChannelEmptied(listener: (channelId: string) => void): void {
    this.emptiedListeners.add(listener);
  }

  /** Forgets a channel whose chat was unsubscribed (no sockets left): its status goes too. */
  forgetChannel(channelId: string): void {
    if (this.clientCount(channelId) === 0) this.connections.delete(channelId);
  }

  clientCount(channelId: string): number {
    return this.clients.get(channelId)?.size ?? 0;
  }

  /** Starts pinging sockets so dead ones (a tab closed without a goodbye) are dropped. */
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

  /** Tells every connected page the server is going down (§12), before the sockets close. */
  announceRestart(): void {
    for (const channelId of this.clients.keys()) {
      this.setConnectionStatus(channelId, 'restarting');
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
