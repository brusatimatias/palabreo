// Step 2 of the pipeline (§6.3): expand each country's Hunspell dictionary into every
// inflected form with hunspell-reader (cspell project, MIT), and merge them by region.
import { regionsMask } from '@palabreo/shared';
import { IterableHunspellReader } from 'hunspell-reader';
import type { HunspellFiles } from './download';
import { addRegionWords, type WordCollection } from './words';

/**
 * Every form a dictionary generates. Forbidden and compound-only forms are left out by the
 * reader's default iterator.
 */
export async function expandDictionary({ aff, dic }: HunspellFiles): Promise<Iterable<string>> {
  return IterableHunspellReader.createFromFiles(aff, dic);
}

/** Expands every country (one at a time, to keep memory flat) into a single collection. */
export async function collectRegionWords(dictionaries: HunspellFiles[]): Promise<WordCollection> {
  const collection: WordCollection = new Map();
  for (const files of dictionaries) {
    const started = Date.now();
    const accepted = addRegionWords(collection, files.region, await expandDictionary(files));
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`  ${files.region}: ${accepted} forms accepted (${seconds} s)`);
  }

  const allRegions = regionsMask(dictionaries.map((files) => files.region));
  const inAll = [...collection.values()].filter(({ regions }) => regions === allRegions).length;
  console.log(`  ${collection.size} distinct words, ${inAll} of them in every region`);
  return collection;
}
