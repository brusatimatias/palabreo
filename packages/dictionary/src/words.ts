// Steps 3–4 of the pipeline (§6.3): filter the expanded Hunspell forms and merge them into
// one entry per normalized word with the bitmask of the regions where it appears.
// Pure functions, no I/O: the pipeline feeds them the words read from each country's files.
import { normalize, regionBit, type RegionCode } from '@palabreo/shared';

export const MIN_WORD_LENGTH = 3;
export const MAX_WORD_LENGTH = 9;

// Only lowercase Spanish letters. Anything with an uppercase letter is a proper noun
// ("Abel") or an acronym ("ADN"); digits, hyphens, apostrophes and dots are out too.
const SPANISH_WORD = /^[a-zñáéíóúü]+$/u;

/**
 * The visible form of an expanded Hunspell word if it can be a game word, or null.
 * Forms are compared in NFC, so a letter with an accent counts as one letter.
 */
export function acceptForm(word: string): string | null {
  const form = word.normalize('NFC');
  if (form.length < MIN_WORD_LENGTH || form.length > MAX_WORD_LENGTH) return null;
  return SPANISH_WORD.test(form) ? form : null;
}

export type CollectedWord = {
  /** Bitmask of the regions where any of its forms appears. */
  regions: number;
  /** Visible forms that normalize to this word, e.g. "papa" and "papá". */
  forms: Set<string>;
};

/** Normalized word → its regions and visible forms. */
export type WordCollection = Map<string, CollectedWord>;

/**
 * Removes the given visible forms (abbreviations) from every word; a word left without
 * forms is dropped. Returns how many words were dropped.
 */
export function excludeForms(collection: WordCollection, forms: Iterable<string>): number {
  let dropped = 0;
  for (const form of forms) {
    const normalized = normalize(form);
    const entry = collection.get(normalized);
    if (!entry?.forms.delete(form)) continue;
    if (entry.forms.size === 0) {
      collection.delete(normalized);
      dropped += 1;
    }
  }
  return dropped;
}

/** Adds one region's expanded words to the collection; returns how many forms were accepted. */
export function addRegionWords(
  collection: WordCollection,
  region: RegionCode,
  words: Iterable<string>,
): number {
  const bit = regionBit(region);
  let accepted = 0;
  for (const word of words) {
    const form = acceptForm(word);
    if (form === null) continue;
    accepted += 1;
    const normalized = normalize(form);
    const entry = collection.get(normalized);
    if (entry) {
      entry.regions |= bit;
      entry.forms.add(form);
    } else {
      collection.set(normalized, { regions: bit, forms: new Set([form]) });
    }
  }
  return accepted;
}
