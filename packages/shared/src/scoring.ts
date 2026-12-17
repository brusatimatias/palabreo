// Letter values and word scoring (§2 "Puntaje").

const LETTER_GROUPS: readonly (readonly [number, string])[] = [
  [1, 'aeoisnrult'],
  [2, 'dg'],
  [3, 'cbmp'],
  [4, 'hfvy'],
  [5, 'q'],
  [8, 'jñx'],
  [10, 'zkw'],
];

/** Points per normalized letter (a–z plus ñ). */
export const LETTER_SCORES: Readonly<Record<string, number>> = Object.freeze(
  Object.fromEntries(
    LETTER_GROUPS.flatMap(([points, letters]) => [...letters].map((letter) => [letter, points])),
  ),
);

/** Multiplier for a word that uses every letter of the seed. */
export const FULL_WORD_MULTIPLIER = 2;

/** Value of one normalized letter. Throws on anything outside [a-zñ]. */
export function letterScore(letter: string): number {
  const points = LETTER_SCORES[letter];
  if (points === undefined) {
    throw new Error(`No score for letter "${letter}": expected a normalized letter`);
  }
  return points;
}

export type WordScore = {
  points: number;
  /** The word uses every letter of the seed (×2). */
  isFullWord: boolean;
};

/**
 * Scores a normalized answer of a board whose seed has `seedLength` letters.
 * Answers are sub-anagrams of the seed, so an answer as long as the seed uses all its letters.
 */
export function scoreWord(normalizedWord: string, seedLength: number): WordScore {
  const base = [...normalizedWord].reduce((sum, letter) => sum + letterScore(letter), 0);
  const isFullWord = [...normalizedWord].length === seedLength;
  return { points: isFullWord ? base * FULL_WORD_MULTIPLIER : base, isFullWord };
}
