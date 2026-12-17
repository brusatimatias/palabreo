// Step 5 of the pipeline (§6.3): word frequencies from FrequencyWords (OpenSubtitles 2018,
// CC-BY-SA 4.0). Pure functions: the pipeline reads the file and passes its text.
import { normalize } from '@palabreo/shared';
import { acceptForm } from './words';

export type FrequencyTable = {
  /** Occurrences of each exact visible form ("canción"): used to pick the `display`. */
  byForm: Map<string, number>;
  /**
   * Occurrences of every form that normalizes to a word, added up: subtitles often drop
   * accents ("cancion"), and those uses count for the word too.
   */
  byNormalized: Map<string, number>;
};

/**
 * Parses a "word count" per line list. Only forms that could be game words are kept, which
 * leaves out most of the 1.2 M lines (names, numbers, longer words) and keeps memory low.
 */
export function parseFrequencyList(text: string): FrequencyTable {
  const byForm = new Map<string, number>();
  const byNormalized = new Map<string, number>();
  for (const line of text.split('\n')) {
    const [word, countText] = line.trim().split(' ');
    if (!word || !countText) continue;
    const form = acceptForm(word);
    const count = Number(countText);
    if (form === null || !Number.isSafeInteger(count) || count <= 0) continue;
    byForm.set(form, (byForm.get(form) ?? 0) + count);
    const normalized = normalize(form);
    byNormalized.set(normalized, (byNormalized.get(normalized) ?? 0) + count);
  }
  return { byForm, byNormalized };
}

/**
 * The visible form to show for a word: the most frequent of its dictionary forms
 * ("papá" over "papa"). Unseen forms or ties fall back to alphabetical order, so the
 * result is stable from one run to the next.
 */
export function pickDisplay(forms: Iterable<string>, table: FrequencyTable): string {
  let best: string | undefined;
  let bestCount = -1;
  for (const form of [...forms].sort()) {
    const count = table.byForm.get(form) ?? 0;
    if (count > bestCount) {
      best = form;
      bestCount = count;
    }
  }
  if (best === undefined) throw new Error('A word needs at least one form');
  return best;
}
