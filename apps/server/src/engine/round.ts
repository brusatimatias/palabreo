// Round start and end (§2 "Tablero", "Ronda").
import {
  type GameOverReason,
  LEVEL_END_MS,
  type Slot,
  goalCount,
  starsFor,
} from '@palabreo/shared';
import { topEntries } from './ranking';
import type { GameOver, GameState, LevelEnd, Random, Round, RoundBoard, Transition } from './state';

/** Players listed on the level-end screen (§7). */
export const LEVEL_TOP_SIZE = 3;

/** Players listed in `game.over`. */
export const GAME_OVER_TOP_SIZE = 10;

/**
 * Fisher–Yates shuffle with the injected random source. A result equal to `avoid` (the seed in
 * order, or the current order on a reshuffle) is rotated by one, which always changes it unless
 * every letter is the same.
 */
export function shuffleLetters(
  letters: readonly string[],
  random: Random,
  avoid?: string,
): string[] {
  const shuffled = [...letters];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  if (avoid !== undefined && shuffled.join('') === avoid) shuffled.push(shuffled.shift()!);
  return shuffled;
}

/** Empty boxes in slot order: index and length of every answer (§2). */
export function slotsOf(board: RoundBoard): Slot[] {
  return board.answers.map((answer, index) => ({ index, length: answer.normalized.length }));
}

/**
 * Starts a round of `state.level` on a board the runtime chose for the game's profile:
 * shuffled letters, empty slots, the goal rounded up and the deadline (§2).
 */
export function startRound(
  state: GameState,
  board: RoundBoard,
  now: number,
  random: Random,
): Transition {
  if (state.phase === 'playing' || state.phase === 'paused') {
    throw new Error(`Can't start a round while the game is ${state.phase}`);
  }
  const { settings, level } = state;
  const letters = shuffleLetters([...board.seed], random, board.seed);
  const goal = goalCount(board.answers.length, settings.goalPercent);
  const endsAt = now + settings.roundSeconds * 1000;
  const round: Round = {
    level,
    board,
    letters,
    found: board.answers.map(() => null),
    goal,
    goalReached: false,
    endsAt,
    remainingMs: null,
    locks: [],
    scores: [],
  };
  return {
    state: { ...state, phase: 'playing', round, levelEnd: null, gameOver: null },
    events: [
      {
        type: 'round.started',
        level,
        region: settings.dictionaryRegion,
        letters,
        slots: slotsOf(board),
        goal,
        endsAt,
        serverNow: now,
      },
    ],
  };
}

/**
 * Ends the round (time up or every answer found, §2): stars, unfound words revealed and the
 * level's top 3. Passing shows the 8 s level-end screen before the next level; failing ends
 * the game ("Fin de la partida"). Locks go away with the round.
 */
export function endRound(state: GameState, now: number): Transition {
  const { round } = state;
  if (!round || (state.phase !== 'playing' && state.phase !== 'paused')) {
    throw new Error(`Can't end a round while the game is ${state.phase}`);
  }
  const total = round.found.length;
  const found = round.found.filter((entry) => entry !== null).length;
  const passed = found >= round.goal;
  const levelEnd: LevelEnd = {
    level: round.level,
    result: passed ? 'passed' : 'failed',
    stars: starsFor(found, total, round.goal),
    found,
    total,
    missed: round.board.answers.flatMap((answer, slotIndex) =>
      round.found[slotIndex] ? [] : [{ slotIndex, word: answer.display }],
    ),
    levelTop: topEntries(round.scores, LEVEL_TOP_SIZE),
    nextRoundAt: passed ? now + LEVEL_END_MS : null,
  };
  const endedRound: Round = { ...round, locks: [], remainingMs: null };
  const events: Transition['events'] = [{ type: 'round.ended', ...levelEnd, serverNow: now }];

  if (passed) {
    return {
      state: { ...state, phase: 'levelEnd', level: round.level + 1, round: endedRound, levelEnd },
      events,
    };
  }
  const gameOver = gameOverOf(state, 'goalMissed', round.level);
  events.push({ type: 'game.over', ...gameOver });
  return { state: { ...state, phase: 'gameOver', round: endedRound, levelEnd, gameOver }, events };
}

function gameOverOf(state: GameState, reason: GameOverReason, level: number): GameOver {
  return { reason, level, topPlayers: topEntries(state.ranking, GAME_OVER_TOP_SIZE) };
}

/**
 * Ends the game when no board of any length is playable for the profile (§2): the runtime calls
 * it after trying every length. The last round, if any, stays as it was shown.
 */
export function endGameWithoutBoards(state: GameState): Transition {
  // Before the first round of a game nothing was reached yet: report the level it tried.
  const level = state.round?.level ?? state.level;
  const gameOver = gameOverOf(state, 'noBoards', level);
  return {
    state: {
      ...state,
      phase: 'gameOver',
      gameOver,
      round: state.round && { ...state.round, locks: [] },
    },
    events: [{ type: 'game.over', ...gameOver }],
  };
}
