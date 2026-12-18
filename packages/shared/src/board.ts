// Boards (§2 "Tablero", §6.1, §6.4): written by the dictionary pipeline, read by the game engine.
import { z } from 'zod';
import { matchesProfile, type RegionProfileId } from './regions';

/** Seed word length range (§2). */
export const SEED_LENGTH = Object.freeze({ min: 6, max: 9 });

/** Shortest valid answer (§2). */
export const MIN_ANSWER_LENGTH = 3;

/** A board is playable for a profile when it has this many answers after filtering (§2, §6.4). */
export const BOARD_ANSWER_COUNT = Object.freeze({ min: 15, max: 40 });

export const boardAnswerSchema = z.object({
  /** Normalized form (§6.5), the one guesses are compared against. */
  normalized: z.string().regex(/^[a-zñ]{3,9}$/),
  /** Visible form, with accents. */
  display: z.string().min(1),
  /** Region bitmask (§6.2). */
  regions: z.number().int().nonnegative(),
});

export type BoardAnswer = z.infer<typeof boardAnswerSchema>;

/**
 * The letters of a normalized word, sorted: two words with the same signature are anagrams.
 * `cantinero → aceinnort`. Sorted by code unit, so ñ goes after z; only used for comparisons
 * and as a board's stored `display_letters` (the engine shuffles them at round start).
 */
export function letterSignature(normalizedWord: string): string {
  return [...normalizedWord].sort().join('');
}

/** Letter → number of occurrences. */
function countLetters(word: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const letter of word) counts.set(letter, (counts.get(letter) ?? 0) + 1);
  return counts;
}

/**
 * Whether `word` can be formed with the letters of `seed`, using each letter at most as many
 * times as it appears there (§2). Both must be normalized; ñ and n are different letters.
 */
export function isSubAnagram(word: string, seed: string): boolean {
  if (word.length > seed.length) return false;
  const available = countLetters(seed);
  for (const letter of word) {
    const left = available.get(letter) ?? 0;
    if (left === 0) return false;
    available.set(letter, left - 1);
  }
  return true;
}

/**
 * Every distinct sub-multiset of a signature with at least `minLength` letters, each one a
 * signature itself. A seed has at most 2^9 of them, so looking each one up in an index of words
 * by signature finds all its sub-anagrams without scanning the whole dictionary (§6.4).
 */
export function subSignatures(signature: string, minLength = MIN_ANSWER_LENGTH): string[] {
  // Runs of equal letters: the signature is sorted, so each letter appears in a single run.
  const groups: Array<[letter: string, count: number]> = [];
  for (const letter of signature) {
    const last = groups.at(-1);
    if (last?.[0] === letter) last[1] += 1;
    else groups.push([letter, 1]);
  }

  const results: string[] = [];
  const build = (groupIndex: number, prefix: string): void => {
    if (groupIndex === groups.length) {
      if (prefix.length >= minLength) results.push(prefix);
      return;
    }
    const [letter, count] = groups[groupIndex]!;
    for (let take = 0; take <= count; take += 1) {
      build(groupIndex + 1, prefix + letter.repeat(take));
    }
  };
  build(0, '');
  return results;
}

/** Slot order (§2): by length, then alphabetically (ñ between n and o). */
export function compareAnswers(a: BoardAnswer, b: BoardAnswer): number {
  return (
    a.normalized.length - b.normalized.length || a.normalized.localeCompare(b.normalized, 'es')
  );
}

export function isPlayableAnswerCount(count: number): boolean {
  return count >= BOARD_ANSWER_COUNT.min && count <= BOARD_ANSWER_COUNT.max;
}

/** A board's answers that are valid for the channel's profile, in stored order (§6.4). */
export function answersForProfile(
  answers: readonly BoardAnswer[],
  profileId: RegionProfileId,
): BoardAnswer[] {
  return answers.filter((answer) => matchesProfile(answer.regions, profileId));
}

/**
 * The answers to play a board with under a profile, or `null` when the filtered count falls
 * outside 15–40 and the engine has to pick another board (§6.4).
 */
export function playableAnswers(
  answers: readonly BoardAnswer[],
  profileId: RegionProfileId,
): BoardAnswer[] | null {
  const filtered = answersForProfile(answers, profileId);
  return isPlayableAnswerCount(filtered.length) ? filtered : null;
}
