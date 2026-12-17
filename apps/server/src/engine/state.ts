// Game state held per channel by the engine (§5.2). Plain, immutable data: the pure rules take a
// state and return a new one with the events to broadcast, so every rule is testable with an
// explicit `now` and no timers.
import type {
  BoardAnswer,
  GamePhase,
  Player,
  RankingEntry,
  ServerEvent,
  ServerEventOf,
  Settings,
} from '@palabreo/shared';

/** Events the rules emit; the snapshot and connection status come from the runtime. */
export type EngineEvent = Exclude<ServerEvent, { type: 'state.snapshot' | 'connection.status' }>;

/** Result of every rule: the next state and what to broadcast, in order. */
export type Transition = { state: GameState; events: EngineEvent[] };

/** Random number in [0, 1); injected so shuffles are reproducible in tests. */
export type Random = () => number;

/** The settings a game runs with (overlay layout and sound don't concern the rules). */
export type GameSettings = Pick<
  Settings,
  'roundSeconds' | 'goalPercent' | 'lockSeconds' | 'dictionaryRegion'
>;

/** The board of a round, chosen by the runtime and already filtered by the game's profile. */
export type RoundBoard = {
  boardId: number;
  seed: string;
  /** Answers valid for the profile, in slot order (as stored, §2); slot index = position. */
  answers: readonly BoardAnswer[];
};

export type FoundAnswer = {
  /** Visible form, with accents. */
  word: string;
  player: Player;
  points: number;
  isFullWord: boolean;
};

export type PlayerLock = {
  player: Player;
  /** Release time; null while paused. */
  releasesAt: number | null;
  /** Time left when paused; null while running. */
  remainingMs: number | null;
  /** Distinct other players who hit since this lock was added; 2 release it (§2). */
  hitsBy: readonly string[];
};

export type Round = {
  level: number;
  board: RoundBoard;
  /** Seed letters in their current (shuffled) order. */
  letters: readonly string[];
  /** One entry per slot: who found it, or null. */
  found: readonly (FoundAnswer | null)[];
  goal: number;
  goalReached: boolean;
  /** Round deadline; null while paused. */
  endsAt: number | null;
  /** Time left when paused; null while running. */
  remainingMs: number | null;
  locks: readonly PlayerLock[];
  /** Points per player in this level, for the level-end top 3. */
  scores: readonly RankingEntry[];
};

export type LevelEnd = Omit<ServerEventOf<'round.ended'>, 'type' | 'serverNow'>;

export type GameOver = Omit<ServerEventOf<'game.over'>, 'type'>;

export type GameState = {
  /** `idle` before the first round of a game and after it is stopped. */
  phase: GamePhase;
  /**
   * Fixed for the whole game: region and round length change only from the next game (§7.9).
   * Goal and lock seconds are read when a round starts and when a lock is added.
   */
  settings: GameSettings;
  /** Level being played, or the next one during the level-end screen. */
  level: number;
  round: Round | null;
  /** Result of the last round, during the level-end screen and after game over. */
  levelEnd: LevelEnd | null;
  gameOver: GameOver | null;
  /** Game ranking: resets when the game restarts from level 1 (§2). */
  ranking: readonly RankingEntry[];
};

/**
 * A game about to start its first round: level 1 with an empty ranking, or the level and
 * ranking of a saved game continued after a restart (§12).
 */
export function createGameState(
  settings: GameSettings,
  { level = 1, ranking = [] }: { level?: number; ranking?: readonly RankingEntry[] } = {},
): GameState {
  return { phase: 'idle', settings, level, round: null, levelEnd: null, gameOver: null, ranking };
}

/**
 * A game under way: a round in progress (playing or paused) or the level-end screen before the
 * next one. Region and round length can't change then (§7.9).
 */
export function isGameRunning(state: GameState): boolean {
  return state.phase === 'playing' || state.phase === 'paused' || state.phase === 'levelEnd';
}
