// Step 5 of the pipeline (§6.3): word frequencies from FrequencyWords (OpenSubtitles 2018,
// CC-BY-SA 4.0). Pure functions: the pipeline reads the file and passes its text.
import { normalize } from '@palabreo/shared';
import { acceptForm } from './words';

/** `words.frequency` is a Postgres integer: counts are capped so a sum can't overflow it. */
const MAX_FREQUENCY = 2_147_483_647;
const addCount = (map: Map<string, number>, key: string, count: number) =>
  map.set(key, Math.min((map.get(key) ?? 0) + count, MAX_FREQUENCY));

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
    addCount(byForm, form, count);
    addCount(byNormalized, normalize(form), count);
  }
  return { byForm, byNormalized };
}

/**
 * The visible form to show for a word: the most frequent of its dictionary forms
 * ("papá" over "papa"). On a tie (including forms never seen in the subtitles) the form
 * with accents wins, since it's the spelled one, then alphabetical order, so the result is
 * stable from one run to the next.
 */
export function pickDisplay(forms: Iterable<string>, table: FrequencyTable): string {
  const ranked = [...forms]
    .map((form) => ({
      form,
      count: table.byForm.get(form) ?? 0,
      accented: form !== normalize(form),
    }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        Number(b.accented) - Number(a.accented) ||
        (a.form < b.form ? -1 : a.form > b.form ? 1 : 0),
    );
  const best = ranked[0];
  if (!best) throw new Error('A word needs at least one form');
  return best.form;
}
