// Fixture boards and helpers for the engine tests: explicit `now` values and a seeded random
// source, so every rule runs deterministically (§10).
import { ALL_REGIONS_MASK, type BoardAnswer, regionBit } from '@palabreo/shared';
import {
  type GameSettings,
  type GameState,
  type Guess,
  type Random,
  type RoundBoard,
  createGameState,
  startRound,
} from '../../src/engine';

export const AR = regionBit('es_AR');

export const SETTINGS: GameSettings = {
  roundSeconds: 120,
  goalPercent: 60,
  lockSeconds: 15,
  dictionaryRegion: 'general',
};

const answer = (
  normalized: string,
  display = normalized,
  regions = ALL_REGIONS_MASK,
): BoardAnswer => ({
  normalized,
  display,
  regions,
});

/**
 * "camino": 15 answers in slot order (length, then alphabetical), so the goal at 60 % is 9 and
 * 2 stars need 12. Includes accented forms to check normalization.
 */
export const CAMINO: RoundBoard = {
  boardId: 1,
  seed: 'camino',
  answers: [
    answer('ano'),
    answer('can'),
    answer('con'),
    answer('mia', 'mía'),
    answer('mio', 'mío'),
    answer('cian', 'cián'),
    answer('cima'),
    answer('coma'),
    answer('mano'),
    answer('mico'),
    answer('mina'),
    answer('mona'),
    answer('manco'),
    answer('camino'),
    answer('camion', 'camión'),
  ],
};

/** "señora": a board with ñ, to check that ñ and n are different letters. */
export const SENORA: RoundBoard = {
  boardId: 2,
  seed: 'señora',
  answers: [
    answer('año'),
    answer('res'),
    answer('ser'),
    answer('seña'),
    answer('señor'),
    answer('señora'),
  ],
};

export const T0 = 1_000_000;
export const SECOND = 1000;

/** Deterministic random source (mulberry32). */
export function seededRandom(seed = 42): Random {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A game playing its first round on `board`, started at T0. */
export function playing(
  board: RoundBoard = CAMINO,
  settings: Partial<GameSettings> = {},
  level = 1,
): GameState {
  const state = createGameState({ ...SETTINGS, ...settings }, { level });
  return startRound(state, board, T0, seededRandom()).state;
}

export const guess = (userId: string, text: string): Guess => ({
  userId,
  username: userId.toUpperCase(),
  text,
});
