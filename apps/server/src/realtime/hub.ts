// WebSocket hub (§5.3): the sockets of every channel, a streamer's game page or a room's players
// (§13). Game events from the engine are broadcast as they come; settings changes and game resets
// push a fresh `state.snapshot`, in the form each kind of page expects.
import type {
  ConnectionStatus,
  RoomPlayerState,
  RoomServerMessage,
  ServerMessage,
} from '@palabreo/shared';
import type { WebSocket } from '@fastify/websocket';
import type { GameState } from '../engine';
import type { ChannelEvents, ChannelMessage } from './channel-events';
import { buildRoomSnapshot, buildSnapshot, type SnapshotContext } from './snapshot';

/** Close code when a channel already has as many sockets as allowed. */
export const TOO_MANY_CONNECTIONS_CLOSE = 1013;

/** Game page sockets per channel: a few browser tabs, never a flood. */
export const MAX_CLIENTS = 5;

/** Every so often each socket is pinged; one that didn't answer the previous ping is dropped. */
export const HEARTBEAT_MS = 30_000;

/** A socket this far behind on reading (tab frozen, network stalled) is dropped. */
const MAX_BUFFERED_BYTES = 1024 * 1024;

/**
 * A streamer's game page, or a room player's page. A room allows one socket per player, which
 * its route enforces, so the room's player cap bounds its sockets instead of MAX_CLIENTS.
 */
export type ClientKind = 'page' | 'room';

type Client = { socket: WebSocket; alive: boolean; kind: ClientKind };

/** Anything the server sends on either socket. */
export type OutgoingMessage = ServerMessage | RoomServerMessage;

/** The part of a snapshot that comes from the database (settings, saved game). */
export type StoredContext = Pick<SnapshotContext, 'soundEnabled' | 'resumable'>;

export type HubOptions = {
  channelEvents: ChannelEvents;
  /** The channel's game in memory, read synchronously when a snapshot is composed. */
  getState: (channelId: string) => GameState | undefined;
  loadContext: (channelId: string, state: GameState | undefined) => Promise<StoredContext>;
  /** A room's player list, for its snapshot and `room.players`; none outside rooms. */
  roomPlayers?: (channelId: string) => RoomPlayerState[];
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
  private readonly roomPlayers: NonNullable<HubOptions['roomPlayers']>;
  private readonly now: HubOptions['now'];
  private readonly onError: HubOptions['onError'];

  constructor({ channelEvents, getState, loadContext, roomPlayers, now, onError }: HubOptions) {
    this.getState = getState;
    this.loadContext = loadContext;
    this.roomPlayers = roomPlayers ?? (() => []);
    this.now = now;
    this.onError = onError;
    channelEvents.subscribe((channelId, message) => this.onChannelMessage(channelId, message));
  }

  /**
   * Registers a socket: sends the snapshot first, then it receives every later event. After the
   * database reads, the game state is read, sent and the socket joins in one synchronous step,
   * so no event can fall in between or arrive twice.
   */
  async connect(channelId: string, socket: WebSocket, kind: ClientKind = 'page'): Promise<void> {
    socket.on('error', (error) => this.onError(channelId, error));
    const context = await this.loadContext(channelId, this.getState(channelId));
    if (socket.readyState !== socket.OPEN) return;
    if (kind === 'page' && this.clientCount(channelId) >= MAX_CLIENTS) {
      socket.close(TOO_MANY_CONNECTIONS_CLOSE, 'too many connections');
      return;
    }
    send(socket, this.compose(channelId, context, kind));
    const client: Client = { socket, alive: true, kind };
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

  /** Sends a message to one socket (pong, command.rejected, room.closed). */
  reply(socket: WebSocket, message: OutgoingMessage): void {
    send(socket, message);
  }

  connectionStatus(channelId: string): ConnectionStatus {
    return this.connections.get(channelId) ?? 'disconnected';
  }

  /**
   * State of the link with the chat platform, shown on the dashboard (§7.9). A room has no
   * platform behind it: its pages only ever hear `restarting` (§5.4).
   */
  setConnectionStatus(channelId: string, status: ConnectionStatus): void {
    if (this.connections.get(channelId) === status) return;
    this.connections.set(channelId, status);
    const message: ServerMessage = { type: 'connection.status', status };
    for (const { socket, kind } of this.clients.get(channelId) ?? []) {
      if (kind === 'page' || status === 'restarting') send(socket, message);
    }
  }

  /** The room's full player list to every player (§13.3): on each join, connect, leave, kick. */
  broadcastRoomPlayers(channelId: string): void {
    this.broadcast(channelId, { type: 'room.players', players: this.roomPlayers(channelId) });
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

  private broadcast(channelId: string, message: OutgoingMessage): void {
    for (const { socket } of this.clients.get(channelId) ?? []) send(socket, message);
  }

  private pushSnapshot(channelId: string): void {
    if (!this.clients.has(channelId)) return;
    this.loadContext(channelId, this.getState(channelId))
      .then((context) => {
        for (const { socket, kind } of this.clients.get(channelId) ?? []) {
          send(socket, this.compose(channelId, context, kind));
        }
      })
      .catch((error: unknown) => this.onError(channelId, error));
  }

  /** The snapshot from the current game state; synchronous on purpose (see connect). */
  private compose(channelId: string, context: StoredContext, kind: ClientKind): OutgoingMessage {
    const state = this.getState(channelId);
    const serverNow = this.now();
    if (kind === 'room') {
      return buildRoomSnapshot(
        state,
        { resumable: context.resumable, serverNow },
        this.roomPlayers(channelId),
      );
    }
    return buildSnapshot(state, {
      ...context,
      connection: this.connectionStatus(channelId),
      serverNow,
    });
  }
}

function send(socket: WebSocket, message: OutgoingMessage): void {
  if (socket.readyState !== socket.OPEN) return;
  if (socket.bufferedAmount > MAX_BUFFERED_BYTES) {
    socket.terminate();
    return;
  }
  socket.send(JSON.stringify(message));
}
