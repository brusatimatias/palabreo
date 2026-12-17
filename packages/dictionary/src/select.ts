// Final selection of the pipeline (§6.3 steps 5–6): applies the frequency threshold, adds the
// regional whitelists and picks each word's `display`. The result is what goes into `words`.
import { normalize, regionBit } from '@palabreo/shared';
import { pickDisplay, type FrequencyTable } from './frequency';
import type { Whitelist } from './whitelists';
import type { WordCollection } from './words';

/** A row of the `words` table. */
export type WordRecord = {
  normalized: string;
  display: string;
  regions: number;
  /** Occurrences in FrequencyWords, all forms added up; 0 when it isn't there. */
  frequency: number;
};

/**
 * Keeps the words used at least `minFrequency` times. Whitelisted words stay regardless,
 * with their region's bit: a word below the threshold keeps only its whitelisted regions,
 * since the whitelist vouches for those and not for the rest.
 */
export function selectWords(
  collection: WordCollection,
  frequencies: FrequencyTable,
  whitelists: Whitelist[],
  minFrequency: number,
): WordRecord[] {
  const whitelisted = new Map<string, { regions: number; forms: Set<string> }>();
  for (const { region, forms } of whitelists) {
    for (const form of forms) {
      const normalized = normalize(form);
      const entry = whitelisted.get(normalized) ?? { regions: 0, forms: new Set<string>() };
      entry.regions |= regionBit(region);
      entry.forms.add(form);
      whitelisted.set(normalized, entry);
    }
  }

  const records: WordRecord[] = [];
  for (const normalized of new Set([...collection.keys(), ...whitelisted.keys()])) {
    const fromDictionary = collection.get(normalized);
    const fromWhitelist = whitelisted.get(normalized);
    const frequency = frequencies.byNormalized.get(normalized) ?? 0;

    const dictionaryRegions = frequency >= minFrequency ? (fromDictionary?.regions ?? 0) : 0;
    const regions = dictionaryRegions | (fromWhitelist?.regions ?? 0);
    if (regions === 0) continue;

    const forms = new Set([...(fromDictionary?.forms ?? []), ...(fromWhitelist?.forms ?? [])]);
    records.push({ normalized, display: pickDisplay(forms, frequencies), regions, frequency });
  }

  return records.sort((a, b) => (a.normalized < b.normalized ? -1 : 1));
}
