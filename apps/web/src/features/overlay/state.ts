// Overlay client state (§5.3–5.4): a pure reducer over the server's messages. The snapshot
// replaces everything; incremental events patch it. Deadlines stay in server time and are
// converted with `clockOffset` when rendered (clock.ts).
import type {
  ConnectionStatus,
  FoundWord,
  GameOverReason,
  GamePhase,
  OverlayLayout,
  Player,
  RankingEntry,
  RegionProfileId,
  RoundResult,
  ServerMessage,
  SlotState,
} from '@palabreo/shared';
import { clockOffset, serverTime } from './clock';

/** Toasts waiting or on screen at once; the oldest is dropped beyond this (§7.5). */
export const TOAST_QUEUE_MAX = 3;

export type OverlayLock = {
  player: Player;
  /** Release time in server ms; null while paused. */
  releasesAt: number | null;
  /** Time left while paused; null while running. */
  remainingMs: number | null;
  /** Full length of the lock, for the ring: exact from `lock.added`, else the first time seen. */
  durationMs: number;
};

/** A seed letter with an id that survives shuffles, so its tile can slide to its new place. */
export type LetterTile = { id: number; letter: string };

export type OverlayRound = {
  level: number;
  region: RegionProfileId;
  tiles: LetterTile[];
  /** Slots found by a live `word.found` (not from a snapshot): only these play the flip. */
  liveFound: number[];
  slots: SlotState[];
  goal: number;
  goalReached: boolean;
  /** Round deadline in server ms; null while paused or after the round ended. */
  endsAt: number | null;
  /** Time left while paused; null otherwise. */
  remainingMs: number | null;
  locks: OverlayLock[];
};

export type OverlayLevelEnd = {
  level: number;
  result: RoundResult;
  stars: number;
  found: number;
  total: number;
  levelTop: RankingEntry[];
  /** When the next level starts, in server ms; null when the game is over. */
  nextRoundAt: number | null;
};

export type OverlayGameOver = {
  reason: GameOverReason;
  level: number;
  topPlayers: RankingEntry[];
};

export type Toast = FoundWord & { id: number };

export type OverlayState = {
  /** False until the first snapshot: the overlay shows its waiting state meanwhile. */
  synced: boolean;
  /** Changes with every new round shown (round start or snapshot): tiles enter again. */
  roundKey: number;
  /** serverNow − local now, from the latest server timestamp. */
  clockOffset: number;
  phase: GamePhase;
  chat: ConnectionStatus;
  layout: OverlayLayout;
  soundEnabled: boolean;
  round: OverlayRound | null;
  levelEnd: OverlayLevelEnd | null;
  gameOver: OverlayGameOver | null;
  toasts: Toast[];
  nextToastId: number;
};

export type OverlayAction =
  | { type: 'message'; message: ServerMessage; receivedAt: number }
  | { type: 'toast.dismissed'; id: number };

export const initialOverlayState: OverlayState = {
  synced: false,
  roundKey: 0,
  clockOffset: 0,
  phase: 'idle',
  chat: 'disconnected',
  layout: 'full',
  soundEnabled: true,
  round: null,
  levelEnd: null,
  gameOver: null,
  toasts: [],
  nextToastId: 1,
};

export function overlayReducer(state: OverlayState, action: OverlayAction): OverlayState {
  if (action.type === 'toast.dismissed') {
    return { ...state, toasts: state.toasts.filter((toast) => toast.id !== action.id) };
  }
  const { message, receivedAt } = action;
  // Every message that carries the server clock refreshes the offset first.
  const synced =
    'serverNow' in message
      ? { ...state, clockOffset: clockOffset(message.serverNow, receivedAt) }
      : state;
  return applyMessage(synced, message, receivedAt);
}

function applyMessage(
  state: OverlayState,
  message: ServerMessage,
  receivedAt: number,
): OverlayState {
  switch (message.type) {
    case 'state.snapshot': {
      // A snapshot of the round already on screen (settings change, reconnection) keeps its
      // tiles and animations; only a different round enters again.
      const same = message.round !== null && isSameRound(state.round, message.round);
      const round: OverlayRound | null = message.round && {
        level: message.round.level,
        region: message.round.region,
        tiles:
          same && state.round
            ? shuffledTiles(state.round.tiles, message.round.letters)
            : newTiles(message.round.letters),
        liveFound: same && state.round ? state.round.liveFound : [],
        slots: message.round.slots,
        goal: message.round.goal,
        goalReached: message.round.goalReached,
        endsAt: message.round.endsAt,
        remainingMs: message.round.remainingMs,
        locks: message.round.locks.map((lock) => ({
          ...lock,
          durationMs: lockLeft(lock, message.serverNow),
        })),
      };
      return {
        ...state,
        synced: true,
        roundKey: same ? state.roundKey : state.roundKey + 1,
        phase: message.phase,
        chat: message.connection,
        layout: message.overlay.layout,
        soundEnabled: message.overlay.soundEnabled,
        round,
        levelEnd: message.levelEnd && withoutMissed(message.levelEnd),
        gameOver: message.gameOver,
        // A snapshot follows a (re)connection or a reset: old toasts would be stale.
        toasts: [],
      };
    }

    case 'round.started':
      return {
        ...state,
        phase: 'playing',
        roundKey: state.roundKey + 1,
        round: {
          level: message.level,
          region: message.region,
          tiles: newTiles(message.letters),
          liveFound: [],
          slots: message.slots.map((slot) => ({ ...slot, found: null, revealed: null })),
          goal: message.goal,
          goalReached: false,
          endsAt: message.endsAt,
          remainingMs: null,
          locks: [],
        },
        levelEnd: null,
        gameOver: null,
      };

    case 'letters.shuffled':
      return state.round
        ? {
            ...state,
            round: { ...state.round, tiles: shuffledTiles(state.round.tiles, message.letters) },
          }
        : state;

    case 'word.found': {
      if (!state.round) return state;
      const found: FoundWord = {
        word: message.word,
        player: message.player,
        points: message.points,
        isFullWord: message.isFullWord,
      };
      const slots = state.round.slots.map((slot) =>
        slot.index === message.slotIndex ? { ...slot, found } : slot,
      );
      const toasts = enqueueToast(state.toasts, { ...found, id: state.nextToastId });
      return {
        ...state,
        round: { ...state.round, slots, liveFound: [...state.round.liveFound, message.slotIndex] },
        toasts,
        nextToastId: state.nextToastId + 1,
      };
    }

    case 'lock.added': {
      if (!state.round) return state;
      const lock: OverlayLock = {
        player: message.player,
        releasesAt: message.releasesAt,
        remainingMs: null,
        durationMs: Math.max(0, message.releasesAt - message.serverNow),
      };
      const others = state.round.locks.filter((l) => l.player.userId !== message.player.userId);
      return { ...state, round: { ...state.round, locks: [...others, lock] } };
    }

    case 'lock.released':
      return state.round
        ? {
            ...state,
            round: {
              ...state.round,
              locks: state.round.locks.filter((l) => l.player.userId !== message.player.userId),
            },
          }
        : state;

    case 'goal.reached':
      return state.round ? { ...state, round: { ...state.round, goalReached: true } } : state;

    case 'round.ended': {
      const missed = new Map(message.missed.map((entry) => [entry.slotIndex, entry.word]));
      const round = state.round && {
        ...state.round,
        slots: state.round.slots.map((slot) => ({
          ...slot,
          revealed: missed.get(slot.index) ?? slot.revealed,
        })),
        endsAt: null,
        remainingMs: null,
        locks: [],
      };
      // The end screen takes over: queued toasts would cover it.
      return { ...state, phase: 'levelEnd', round, levelEnd: withoutMissed(message), toasts: [] };
    }

    case 'game.over':
      return {
        ...state,
        phase: 'gameOver',
        gameOver: { reason: message.reason, level: message.level, topPlayers: message.topPlayers },
      };

    case 'game.paused': {
      if (!state.round) return { ...state, phase: 'paused' };
      // The event has no serverNow: the locks freeze at the time left by our clock estimate.
      const now = serverTime(receivedAt, state.clockOffset);
      return {
        ...state,
        phase: 'paused',
        round: {
          ...state.round,
          endsAt: null,
          remainingMs: message.remainingMs,
          locks: state.round.locks.map((lock) => ({
            ...lock,
            releasesAt: null,
            remainingMs: lockLeft(lock, now),
          })),
        },
      };
    }

    case 'game.resumed': {
      if (!state.round) return { ...state, phase: 'playing' };
      const known = new Map(state.round.locks.map((lock) => [lock.player.userId, lock]));
      return {
        ...state,
        phase: 'playing',
        round: {
          ...state.round,
          endsAt: message.endsAt,
          remainingMs: null,
          locks: message.locks.map((lock) => ({
            player: lock.player,
            releasesAt: lock.releasesAt,
            remainingMs: null,
            durationMs:
              known.get(lock.player.userId)?.durationMs ??
              Math.max(0, lock.releasesAt - message.serverNow),
          })),
        },
      };
    }

    case 'connection.status':
      return { ...state, chat: message.status };

    case 'pong':
    case 'command.rejected':
      return state;
  }
}

/** Time left on a lock at a given server time. */
function lockLeft(
  lock: { releasesAt: number | null; remainingMs: number | null },
  serverNow: number,
): number {
  if (lock.remainingMs !== null) return lock.remainingMs;
  return lock.releasesAt === null ? 0 : Math.max(0, lock.releasesAt - serverNow);
}

/** The level-end fields the overlay keeps (missed words already live in the slots). */
function withoutMissed(levelEnd: OverlayLevelEnd & { missed?: unknown }): OverlayLevelEnd {
  return {
    level: levelEnd.level,
    result: levelEnd.result,
    stars: levelEnd.stars,
    found: levelEnd.found,
    total: levelEnd.total,
    levelTop: levelEnd.levelTop,
    nextRoundAt: levelEnd.nextRoundAt,
  };
}

function newTiles(letters: readonly string[]): LetterTile[] {
  return letters.map((letter, id) => ({ id, letter }));
}

/**
 * The tiles in the shuffled order, each letter keeping the id of a tile with that letter (the
 * seed can repeat letters, so the first unused match is taken).
 */
export function shuffledTiles(
  tiles: readonly LetterTile[],
  letters: readonly string[],
): LetterTile[] {
  const unused = [...tiles];
  let nextId = Math.max(-1, ...tiles.map((tile) => tile.id)) + 1;
  return letters.map((letter) => {
    const index = unused.findIndex((tile) => tile.letter === letter);
    if (index === -1) return { id: nextId++, letter };
    const [tile] = unused.splice(index, 1);
    return tile!;
  });
}

/**
 * Queues a toast (max 3, §7.5). The head is on screen, so when the queue is full the oldest
 * *waiting* toast is dropped instead of cutting the one being read.
 */
function enqueueToast(toasts: readonly Toast[], toast: Toast): Toast[] {
  const [head, ...waiting] = toasts;
  if (!head) return [toast];
  return [head, ...[...waiting, toast].slice(-(TOAST_QUEUE_MAX - 1))];
}

/** Whether a snapshot's round is the one already shown: same level and the same seed letters. */
function isSameRound(current: OverlayRound | null, next: { level: number; letters: string[] }) {
  if (!current || current.level !== next.level) return false;
  const sorted = (letters: readonly string[]) => [...letters].sort().join('');
  return sorted(current.tiles.map((tile) => tile.letter)) === sorted(next.letters);
}
