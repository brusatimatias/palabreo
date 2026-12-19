// The players of every room, in memory only (§13.3): rooms keep no players table. A player's
// identity lives in their cookie (§13.4), so after a restart, or once an idle room was released,
// players are added back as their pages come back.
import { ROOM_MAX_PLAYERS, type RoomPlayer, playerNameKey } from '@palabreo/shared';
import type { RoomIdentity } from '../auth/room-cookie';

/** A player as the registry keeps it. */
export type RegisteredPlayer = RoomPlayer & {
  /** Whether a page of theirs is connected; set by the room socket. */
  online: boolean;
};

export type JoinResult =
  { ok: true; player: RegisteredPlayer } | { ok: false; reason: 'full' | 'nameTaken' };

type RoomEntry = {
  players: Map<string, RegisteredPlayer>;
  /** Ids the host kicked out: their cookie is no longer accepted while the room is in memory. */
  kicked: Set<string>;
};

export class RoomRegistry {
  private readonly rooms = new Map<string, RoomEntry>();

  constructor(private readonly newId: () => string) {}

  private entry(roomId: string): RoomEntry {
    let entry = this.rooms.get(roomId);
    if (!entry) {
      entry = { players: new Map(), kicked: new Set() };
      this.rooms.set(roomId, entry);
    }
    return entry;
  }

  /**
   * Adds a new player with a name already validated by `playerNameSchema`: refused when the
   * room is full or someone in it has the same name, compared without case or accents.
   */
  join(roomId: string, { name, isHost }: { name: string; isHost: boolean }): JoinResult {
    const entry = this.entry(roomId);
    if (entry.players.size >= ROOM_MAX_PLAYERS) return { ok: false, reason: 'full' };
    const key = playerNameKey(name);
    for (const player of entry.players.values()) {
      if (playerNameKey(player.name) === key) return { ok: false, reason: 'nameTaken' };
    }
    const player: RegisteredPlayer = { id: this.newId(), name, isHost, online: false };
    entry.players.set(player.id, player);
    return { ok: true, player };
  }

  /**
   * The player a valid cookie names, added back if the room forgot them (a restart, an idle
   * room released). The cookie's name and role are kept even if someone took that name in
   * between or the room is full: they were in first (§13.4). Null for a kicked player.
   */
  restore(identity: RoomIdentity): RegisteredPlayer | null {
    const entry = this.entry(identity.roomId);
    if (entry.kicked.has(identity.playerId)) return null;
    let player = entry.players.get(identity.playerId);
    if (!player) {
      player = {
        id: identity.playerId,
        name: identity.name,
        isHost: identity.isHost,
        online: false,
      };
      entry.players.set(player.id, player);
    }
    return player;
  }

  get(roomId: string, playerId: string): RegisteredPlayer | undefined {
    return this.rooms.get(roomId)?.players.get(playerId);
  }

  /** The room's players in the order they came in. */
  players(roomId: string): RegisteredPlayer[] {
    return [...(this.rooms.get(roomId)?.players.values() ?? [])];
  }

  setOnline(roomId: string, playerId: string, online: boolean): void {
    const player = this.get(roomId, playerId);
    if (player) player.online = online;
  }

  /** Kicks a guest out (never the host). False when there's no such guest. */
  kick(roomId: string, playerId: string): boolean {
    const entry = this.rooms.get(roomId);
    const player = entry?.players.get(playerId);
    if (!entry || !player || player.isHost) return false;
    entry.players.delete(playerId);
    entry.kicked.add(playerId);
    return true;
  }

  /**
   * Rooms with a page connected: the expiry sweep never deletes these (§13.7). Rooms whose
   * players are all offline don't count, so a room nobody opened can still expire.
   */
  connectedRoomIds(): string[] {
    return [...this.rooms]
      .filter(([, entry]) => [...entry.players.values()].some((player) => player.online))
      .map(([roomId]) => roomId);
  }

  /** Forgets a room's players and kicks, when it goes idle or is deleted. */
  release(roomId: string): void {
    this.rooms.delete(roomId);
  }
}
