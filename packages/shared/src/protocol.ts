// WebSocket protocol (§5.3–5.5, §13): server→client events, game page and room→server commands,
// ping/pong. Every message is a flat object discriminated by `type`. Deadlines travel as epoch ms
// next to `serverNow`, so clients can compensate their clock offset.
import { z } from 'zod';
import { regionProfileIdSchema } from './regions';
import { roomPlayerSchema } from './room';

const epochMs = z.number().int().nonnegative();
const count = z.number().int().nonnegative();

/** One normalized letter of the seed (never accented; ñ is its own letter). */
export const letterSchema = z.string().regex(/^[a-zñ]$/);

export const playerSchema = z.object({
  /** User id on the chat platform. */
  userId: z.string().min(1),
  username: z.string().min(1),
});

export type Player = z.infer<typeof playerSchema>;

/** An answer's empty box: its position in the sorted answer list and its length. */
export const slotSchema = z.object({
  index: count,
  length: z.number().int().min(3).max(9),
});

export type Slot = z.infer<typeof slotSchema>;

export const foundWordSchema = z.object({
  /** Visible form, with accents. */
  word: z.string().min(1),
  player: playerSchema,
  points: count,
  isFullWord: z.boolean(),
});

export type FoundWord = z.infer<typeof foundWordSchema>;

export const slotStateSchema = slotSchema.extend({
  found: foundWordSchema.nullable(),
  /** Visible form of an answer nobody found, revealed when the round ends. */
  revealed: z.string().min(1).nullable(),
});

export type SlotState = z.infer<typeof slotStateSchema>;

export const lockSchema = z.object({
  player: playerSchema,
  releasesAt: epochMs,
});

export type Lock = z.infer<typeof lockSchema>;

/** A lock inside the snapshot: like the round timer, it freezes while the game is paused. */
export const lockStateSchema = z.object({
  player: playerSchema,
  /** Release time; null while paused. */
  releasesAt: epochMs.nullable(),
  /** Time left when paused; null while running. */
  remainingMs: count.nullable(),
});

export type LockState = z.infer<typeof lockStateSchema>;

export const rankingEntrySchema = z.object({
  player: playerSchema,
  points: count,
  words: count,
});

export type RankingEntry = z.infer<typeof rankingEntrySchema>;

export const roundResultSchema = z.enum(['passed', 'failed']);

export type RoundResult = z.infer<typeof roundResultSchema>;

export const starsSchema = z.number().int().min(0).max(3);

export const CONNECTION_STATUSES = [
  'connecting',
  'connected',
  'disconnected',
  'error',
  'restarting',
  'authError',
] as const;

/**
 * State of the link with the chat platform (and `restarting` before a server shutdown).
 * `authError`: the platform no longer accepts the streamer's token and it couldn't be refreshed;
 * the dashboard asks them to reconnect their account (§8).
 */
export const connectionStatusSchema = z.enum(CONNECTION_STATUSES);

export type ConnectionStatus = z.infer<typeof connectionStatusSchema>;

export const GAME_PHASES = ['idle', 'playing', 'paused', 'levelEnd', 'gameOver'] as const;

export const gamePhaseSchema = z.enum(GAME_PHASES);

export type GamePhase = z.infer<typeof gamePhaseSchema>;

/**
 * A game under way: a round in progress (playing or paused) or the level-end screen before the
 * next one. Region and round length can't change then (§7.9).
 */
export function isRunningPhase(phase: GamePhase): boolean {
  return phase === 'playing' || phase === 'paused' || phase === 'levelEnd';
}

// ---------------------------------------------------------------------------
// Payloads shared between incremental events and the snapshot
// ---------------------------------------------------------------------------

const roundEndedFields = {
  level: z.number().int().min(1),
  result: roundResultSchema,
  stars: starsSchema,
  found: count,
  total: count,
  /** Answers nobody found, with their visible form. */
  missed: z.array(z.object({ slotIndex: count, word: z.string().min(1) })),
  /** Top 3 players of this level. */
  levelTop: z.array(rankingEntrySchema).max(3),
  /** When the next level starts (after the 8 s level-end screen); null when the game is over. */
  nextRoundAt: epochMs.nullable(),
};

/**
 * Why a game ended: the goal wasn't reached ("Fin de la partida"), or no board of any length is
 * playable for the profile, which the dashboard explains (§2).
 */
export const GAME_OVER_REASONS = ['goalMissed', 'noBoards'] as const;

export const gameOverReasonSchema = z.enum(GAME_OVER_REASONS);

export type GameOverReason = z.infer<typeof gameOverReasonSchema>;

const gameOverFields = {
  reason: gameOverReasonSchema,
  /** Highest level reached. */
  level: z.number().int().min(1),
  topPlayers: z.array(rankingEntrySchema),
};

export const roundStateSchema = z.object({
  level: z.number().int().min(1),
  region: regionProfileIdSchema,
  letters: z.array(letterSchema).min(6).max(9),
  slots: z.array(slotStateSchema),
  /** Answers needed to pass the level. */
  goal: count,
  goalReached: z.boolean(),
  /** Round deadline; null while paused. */
  endsAt: epochMs.nullable(),
  /** Time left when paused; null while running. */
  remainingMs: count.nullable(),
  locks: z.array(lockStateSchema),
});

export type RoundState = z.infer<typeof roundStateSchema>;

// ---------------------------------------------------------------------------
// Server → client events (§5.4)
// ---------------------------------------------------------------------------

export const stateSnapshotEventSchema = z.object({
  type: z.literal('state.snapshot'),
  serverNow: epochMs,
  phase: gamePhaseSchema,
  connection: connectionStatusSchema,
  /** The streamer's `soundEnabled` setting: the game page plays its sounds only when on. */
  soundEnabled: z.boolean(),
  /** Current or last round; null before the first round of a game. */
  round: roundStateSchema.nullable(),
  /**
   * Result of the last round: present during the level-end screen and after game over
   * (the "Fin de la partida" screen still shows stars, found/total and revealed words).
   */
  levelEnd: z.object(roundEndedFields).nullable(),
  /** Present after the game is over. */
  gameOver: z.object(gameOverFields).nullable(),
  /** Game ranking (resets when the game restarts from level 1). */
  ranking: z.array(rankingEntrySchema),
  /**
   * A game interrupted by a server restart that can be continued (§12); the dashboard offers
   * "Continuar desde el nivel X" or "Empezar de nuevo". Null when there is none.
   */
  resumable: z.object({ level: z.number().int().min(1) }).nullable(),
});

export const roundStartedEventSchema = z.object({
  type: z.literal('round.started'),
  level: z.number().int().min(1),
  region: regionProfileIdSchema,
  letters: z.array(letterSchema).min(6).max(9),
  slots: z.array(slotSchema),
  goal: count,
  endsAt: epochMs,
  serverNow: epochMs,
});

export const lettersShuffledEventSchema = z.object({
  type: z.literal('letters.shuffled'),
  letters: z.array(letterSchema).min(6).max(9),
});

export const wordFoundEventSchema = z.object({
  type: z.literal('word.found'),
  slotIndex: count,
  ...foundWordSchema.shape,
});

export const lockAddedEventSchema = z.object({
  type: z.literal('lock.added'),
  player: playerSchema,
  releasesAt: epochMs,
  serverNow: epochMs,
});

export const lockReleasedEventSchema = z.object({
  type: z.literal('lock.released'),
  player: playerSchema,
});

export const goalReachedEventSchema = z.object({
  type: z.literal('goal.reached'),
  level: z.number().int().min(1),
});

export const roundEndedEventSchema = z.object({
  type: z.literal('round.ended'),
  ...roundEndedFields,
  serverNow: epochMs,
});

export const gameOverEventSchema = z.object({
  type: z.literal('game.over'),
  ...gameOverFields,
});

/** Clients freeze the round timer and every lock until `game.resumed`. */
export const gamePausedEventSchema = z.object({
  type: z.literal('game.paused'),
  remainingMs: count,
});

export const gameResumedEventSchema = z.object({
  type: z.literal('game.resumed'),
  /** Round deadline recalculated from the time left at pause. */
  endsAt: epochMs,
  /** Locks with their recalculated release times. */
  locks: z.array(lockSchema),
  serverNow: epochMs,
});

export const connectionStatusEventSchema = z.object({
  type: z.literal('connection.status'),
  status: connectionStatusSchema,
});

/** Every event but the snapshot: the same on the game page and in a room. */
const incrementalEventSchemas = [
  roundStartedEventSchema,
  lettersShuffledEventSchema,
  wordFoundEventSchema,
  lockAddedEventSchema,
  lockReleasedEventSchema,
  goalReachedEventSchema,
  roundEndedEventSchema,
  gameOverEventSchema,
  gamePausedEventSchema,
  gameResumedEventSchema,
  connectionStatusEventSchema,
] as const;

export const serverEventSchema = z.discriminatedUnion('type', [
  stateSnapshotEventSchema,
  ...incrementalEventSchemas,
]);

export type ServerEvent = z.infer<typeof serverEventSchema>;
export type ServerEventType = ServerEvent['type'];
export type ServerEventOf<T extends ServerEventType> = Extract<ServerEvent, { type: T }>;

// ---------------------------------------------------------------------------
// Dashboard → server commands (§5.5); only the authenticated channel owner may send them
// ---------------------------------------------------------------------------

const command = <T extends string>(type: T) => z.strictObject({ type: z.literal(type) });

export const gameStartCommandSchema = z.strictObject({
  type: z.literal('game.start'),
  /** `new`: from level 1. `saved`: continue from the level saved before a restart (§12). */
  from: z.enum(['new', 'saved']),
});

export const commandSchema = z.discriminatedUnion('type', [
  gameStartCommandSchema,
  command('game.pause'),
  command('game.resume'),
  command('game.skipLevel'),
  command('game.restart'),
  command('game.stop'),
  command('letters.shuffle'),
]);

export type Command = z.infer<typeof commandSchema>;
export type CommandType = Command['type'];

// ---------------------------------------------------------------------------
// Keepalive (§12): clients send `ping` every 60 s; `pong` carries the server clock
// ---------------------------------------------------------------------------

export const PING_INTERVAL_MS = 60_000;

export const pingMessageSchema = z.strictObject({ type: z.literal('ping') });

export const pongMessageSchema = z.object({ type: z.literal('pong'), serverNow: epochMs });

/**
 * Why a dashboard command was rejected: no saved game to continue, a game already running
 * (for "Continuar"), or anything unexpected (`internal`, details only in the server logs).
 */
export const COMMAND_REJECTION_REASONS = ['noSavedGame', 'gameRunning', 'internal'] as const;

export const commandRejectionReasonSchema = z.enum(COMMAND_REJECTION_REASONS);

export type CommandRejectionReason = z.infer<typeof commandRejectionReasonSchema>;

/** A command that couldn't be applied; the dashboard shows its own copy. */
export const commandRejectedMessageSchema = z.object({
  type: z.literal('command.rejected'),
  command: z.enum(commandSchema.options.map((option) => option.shape.type.value)),
  reason: commandRejectionReasonSchema,
});

export type CommandRejectedMessage = z.infer<typeof commandRejectedMessageSchema>;

// ---------------------------------------------------------------------------
// Socket messages
// ---------------------------------------------------------------------------

/** Everything the server sends on the dashboard socket. */
export const serverMessageSchema = z.discriminatedUnion('type', [
  ...serverEventSchema.options,
  pongMessageSchema,
  commandRejectedMessageSchema,
]);

export type ServerMessage = z.infer<typeof serverMessageSchema>;

/** What `/ws/dashboard` accepts: commands and ping. */
export const dashboardClientMessageSchema = z.discriminatedUnion('type', [
  ...commandSchema.options,
  pingMessageSchema,
]);

export type DashboardClientMessage = z.infer<typeof dashboardClientMessageSchema>;

// ---------------------------------------------------------------------------
// Rooms (§13): the room socket adds the player list, the kick notice, guesses and kicks
// ---------------------------------------------------------------------------

/** A room's player as every player sees them: the list on the room page (§13.3). */
export const roomPlayerStateSchema = roomPlayerSchema.extend({ online: z.boolean() });

export type RoomPlayerState = z.infer<typeof roomPlayerStateSchema>;

/**
 * The room's snapshot: the game page's without the sound, which in a room is each device's own
 * preference (§13.6), and with the player list (§5.3). `connection` is only ever `restarting`
 * besides the default, since a room has no chat platform behind it.
 */
export const roomSnapshotEventSchema = stateSnapshotEventSchema
  .omit({ soundEnabled: true })
  .extend({ players: z.array(roomPlayerStateSchema) });

export type RoomSnapshotEvent = z.infer<typeof roomSnapshotEventSchema>;

/** The full player list, sent to every player on each join, connect, disconnect and kick. */
export const roomPlayersEventSchema = z.object({
  type: z.literal('room.players'),
  players: z.array(roomPlayerStateSchema),
});

/** Close code of a room socket the same player replaced with a newer one (another tab). */
export const ROOM_REPLACED_CLOSE = 4000;

/** Close code of a room socket right after `room.closed`: the host kicked the player out. */
export const ROOM_KICKED_CLOSE = 4001;

export const ROOM_CLOSED_REASONS = ['kicked'] as const;

/** Only to the kicked player, right before the server closes their socket (§13.3). */
export const roomClosedEventSchema = z.object({
  type: z.literal('room.closed'),
  reason: z.enum(ROOM_CLOSED_REASONS),
});

export const GUESS_MAX_LENGTH = 30;

/** A player's word, from any player, host included; it has no answer (§13.5). */
export const guessMessageSchema = z.strictObject({
  type: z.literal('guess'),
  text: z.string().min(1).max(GUESS_MAX_LENGTH),
});

/** Host only: kicks a guest (§13.3). */
export const roomKickMessageSchema = z.strictObject({
  type: z.literal('room.kick'),
  playerId: z.uuid(),
});

/** Everything the server sends on the room socket. */
export const roomServerMessageSchema = z.discriminatedUnion('type', [
  roomSnapshotEventSchema,
  ...incrementalEventSchemas,
  roomPlayersEventSchema,
  roomClosedEventSchema,
  pongMessageSchema,
  commandRejectedMessageSchema,
]);

export type RoomServerMessage = z.infer<typeof roomServerMessageSchema>;

/**
 * What `/ws/room/:code` accepts: guesses and ping from any player; the game commands and kicks,
 * which the server applies only from the host's socket (§5.5).
 */
export const roomClientMessageSchema = z.discriminatedUnion('type', [
  ...commandSchema.options,
  guessMessageSchema,
  roomKickMessageSchema,
  pingMessageSchema,
]);

export type RoomClientMessage = z.infer<typeof roomClientMessageSchema>;
