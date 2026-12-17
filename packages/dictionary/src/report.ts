// Summaries printed by the pipeline. Words: how many words each profile and country gets, and the
// length distribution, to spot a bad threshold or a broken dictionary at a glance.
import {
  REGION_CODES,
  REGION_NAMES,
  REGION_PROFILES,
  SEED_LENGTH,
  matchesProfile,
  playableAnswers,
  regionBit,
} from '@palabreo/shared';
import type { BoardRecord } from './boards';
import type { WordRecord } from './select';
import { MAX_WORD_LENGTH, MIN_WORD_LENGTH } from './words';

export function buildReport(words: WordRecord[]): string[] {
  const count = (predicate: (word: WordRecord) => boolean) => words.filter(predicate).length;
  const lines = [`Words: ${words.length}`, 'By profile:'];

  // Named profiles only; the single countries are listed below.
  for (const profile of REGION_PROFILES.filter((p) => !p.id.startsWith('es_'))) {
    lines.push(`  ${profile.label}: ${count((w) => matchesProfile(w.regions, profile.id))}`);
  }

  lines.push('By country:');
  for (const code of REGION_CODES) {
    const bit = regionBit(code);
    lines.push(`  ${code} ${REGION_NAMES[code]}: ${count((w) => (w.regions & bit) !== 0)}`);
  }

  lines.push('By length:');
  for (let length = MIN_WORD_LENGTH; length <= MAX_WORD_LENGTH; length++) {
    lines.push(`  ${length}: ${count((w) => w.normalized.length === length)}`);
  }
  return lines;
}

/** Boards each length needs, at least, for every level to have variety (§6.4). */
export const TARGET_BOARDS_PER_LENGTH = 300;

/**
 * Summary printed by build-boards: boards per seed length, how many stay playable (15–40
 * answers) under each named profile, and the lengths that miss the target.
 */
export function buildBoardsReport(boards: BoardRecord[]): string[] {
  const lengths = Array.from(
    { length: SEED_LENGTH.max - SEED_LENGTH.min + 1 },
    (_, i) => SEED_LENGTH.min + i,
  );
  const ofLength = (length: number) => boards.filter((board) => board.length === length);
  const lines = [`Boards: ${boards.length}`, 'By seed length:'];
  for (const length of lengths) lines.push(`  ${length}: ${ofLength(length).length}`);

  lines.push(`Playable by profile (${lengths.join(' / ')} letters):`);
  for (const profile of REGION_PROFILES.filter((p) => !p.id.startsWith('es_'))) {
    const counts = lengths.map(
      (length) =>
        ofLength(length).filter((board) => playableAnswers(board.answers, profile.id) !== null)
          .length,
    );
    lines.push(`  ${profile.label}: ${counts.join(' / ')}`);
  }

  const short = lengths.filter((length) => ofLength(length).length < TARGET_BOARDS_PER_LENGTH);
  lines.push(
    short.length === 0
      ? `Every length has at least ${TARGET_BOARDS_PER_LENGTH} boards.`
      : `Below the target of ${TARGET_BOARDS_PER_LENGTH}: ${short.join(', ')} letters.`,
  );
  return lines;
}
