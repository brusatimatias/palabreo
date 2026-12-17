// Dashboard commands that change a running game (§5.5): pause/resume, shuffle, skip level and
// restart. `game.start` and `game.stop` are the runtime's (a new state, or none).
import { tick } from './tick';
import {
  createGameState,
  type GameState,
  type Random,
  type RoundBoard,
  type Transition,
} from './state';
import { shuffleLetters, startRound } from './round';

const unchanged = (state: GameState): Transition => ({ state, events: [] });

/**
 * Freezes the round timer and every lock (§5.4 `game.paused`): their deadlines become the time
 * left. Whatever was already due at `now` is applied first.
 */
export function pauseGame(state: GameState, now: number): Transition {
  const ticked = tick(state, now);
  const { round } = ticked.state;
  if (ticked.state.phase !== 'playing' || !round || round.endsAt === null) return ticked;

  const remainingMs = round.endsAt - now;
  const locks = round.locks.map((lock) => ({
    ...lock,
    releasesAt: null,
    remainingMs: lock.releasesAt === null ? lock.remainingMs : lock.releasesAt - now,
  }));
  return {
    state: {
      ...ticked.state,
      phase: 'paused',
      round: { ...round, endsAt: null, remainingMs, locks },
    },
    events: [...ticked.events, { type: 'game.paused', remainingMs }],
  };
}

/** Restarts the frozen round timer and locks from the time they had left (§5.4 `game.resumed`). */
export function resumeGame(state: GameState, now: number): Transition {
  const { round } = state;
  if (state.phase !== 'paused' || !round || round.remainingMs === null) return unchanged(state);

  const endsAt = now + round.remainingMs;
  const locks = round.locks.map((lock) => ({
    ...lock,
    releasesAt: now + (lock.remainingMs ?? 0),
    remainingMs: null,
  }));
  return {
    state: { ...state, phase: 'playing', round: { ...round, endsAt, remainingMs: null, locks } },
    events: [
      {
        type: 'game.resumed',
        endsAt,
        locks: locks.map((lock) => ({ player: lock.player, releasesAt: lock.releasesAt })),
        serverNow: now,
      },
    ],
  };
}

/** New order for the letters of the round in progress (playing or paused). */
export function shuffleRound(state: GameState, random: Random): Transition {
  const { round } = state;
  if ((state.phase !== 'playing' && state.phase !== 'paused') || !round) return unchanged(state);

  const letters = shuffleLetters(round.letters, random, round.letters.join(''));
  return {
    state: { ...state, round: { ...round, letters } },
    events: [{ type: 'letters.shuffled', letters }],
  };
}

/**
 * Leaves the current board and starts the next level right away on `board`, which the runtime
 * chose for that level's length (§2 "Saltar nivel"): no level-end screen, no stars, the points
 * already won stay, and it never ends the game.
 */
export function skipLevel(
  state: GameState,
  board: RoundBoard,
  now: number,
  random: Random,
): Transition {
  const { round } = state;
  if ((state.phase !== 'playing' && state.phase !== 'paused') || !round) return unchanged(state);
  return startRound({ ...state, phase: 'levelEnd', level: round.level + 1 }, board, now, random);
}

/**
 * A new game from level 1 with an empty ranking (§2), on `board`, chosen for level 1. Takes the
 * current settings: a restart is a new game, so region and round length may change (§7.9).
 */
export function restartGame(
  settings: GameState['settings'],
  board: RoundBoard,
  now: number,
  random: Random,
): Transition {
  return startRound(createGameState(settings), board, now, random);
}
