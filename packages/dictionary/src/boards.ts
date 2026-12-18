// Board generation (§6.4): seeds are `general` words of 6–9 letters; each seed's answers are its
// sub-anagrams across the whole `words` table, each with its own region bitmask; a seed becomes a
// board when it has 15–40 answers for `general`.
import {
  type BoardAnswer,
  SEED_LENGTH,
  compareAnswers,
  isPlayableAnswerCount,
  letterSignature,
  matchesProfile,
  subSignatures,
} from '@palabreo/shared';
import type { WordRecord } from './select';

export type BoardRecord = {
  /** Normalized seed word. */
  seed: string;
  /** The seed's letters sorted (`letterSignature`); the engine shuffles them per round. */
  displayLetters: string;
  length: number;
  /** Every sub-anagram with its region bitmask, in slot order (§2). */
  answers: BoardAnswer[];
};

/** Words grouped by letter signature: each group is a set of anagrams. */
function indexBySignature(words: readonly WordRecord[]): Map<string, WordRecord[]> {
  const index = new Map<string, WordRecord[]>();
  for (const word of words) {
    const signature = letterSignature(word.normalized);
    const group = index.get(signature);
    if (group) group.push(word);
    else index.set(signature, [word]);
  }
  return index;
}

/** Most frequent first, then alphabetical, so the chosen seed is stable across runs. */
function bySeedPreference(a: WordRecord, b: WordRecord): number {
  return b.frequency - a.frequency || a.normalized.localeCompare(b.normalized, 'es');
}

/**
 * Builds every board the dictionary allows, sorted by length and seed.
 *
 * Seeds that are anagrams of each other (`ramas`/`armas`) share their letters and therefore
 * their answers: they would be the same board twice, so each set of letters yields one board,
 * seeded by its most frequent `general` word.
 *
 * `storedSeeds` maps letters to the seed the database already has for them: it wins while it's
 * still a `general` word of the group, so a rebuild doesn't move a board to another seed (and a
 * new id) just because frequencies shifted, and the board keeps its play history.
 */
export function buildBoards(
  words: readonly WordRecord[],
  storedSeeds: ReadonlyMap<string, string> = new Map(),
): BoardRecord[] {
  const index = indexBySignature(words);
  const boards: BoardRecord[] = [];

  for (const [signature, group] of index) {
    if (signature.length < SEED_LENGTH.min || signature.length > SEED_LENGTH.max) continue;
    const candidates = group.filter((word) => matchesProfile(word.regions, 'general'));
    const stored = storedSeeds.get(signature);
    const seed =
      candidates.find((word) => word.normalized === stored) ?? candidates.sort(bySeedPreference)[0];
    if (!seed) continue;

    const answers: BoardAnswer[] = [];
    for (const sub of subSignatures(signature)) {
      for (const word of index.get(sub) ?? []) {
        answers.push({ normalized: word.normalized, display: word.display, regions: word.regions });
      }
    }
    const generalCount = answers.filter((answer) =>
      matchesProfile(answer.regions, 'general'),
    ).length;
    if (!isPlayableAnswerCount(generalCount)) continue;

    boards.push({
      seed: seed.normalized,
      displayLetters: signature,
      length: signature.length,
      answers: answers.sort(compareAnswers),
    });
  }

  return boards.sort((a, b) => a.length - b.length || a.seed.localeCompare(b.seed, 'es'));
}
