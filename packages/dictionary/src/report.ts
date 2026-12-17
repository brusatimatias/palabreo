// Summary printed after the pipeline: how many words each profile and country gets, and the
// length distribution, to spot a bad threshold or a broken dictionary at a glance.
import {
  REGION_CODES,
  REGION_NAMES,
  REGION_PROFILES,
  matchesProfile,
  regionBit,
} from '@palabreo/shared';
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
