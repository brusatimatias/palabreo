// `pnpm dictionary:load-words` — offline pipeline (docs/SPEC.md §6.3): download RLA-ES →
// expand → filters → union with region bitmasks → frequency → regional whitelists → load `words`.
//
// Options: --min-frequency=N (default 20): occurrences in FrequencyWords a word needs to get in.
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { matchesProfile } from '@palabreo/shared';
import { downloadSources } from './download';
import { collectRegionWords } from './expand';
import { parseFrequencyList } from './frequency';
import { selectWords } from './select';
import { readWhitelists } from './whitelists';

/**
 * Default frequency threshold, chosen on the real data (2026-12-17): at 20 the dictionary keeps
 * ~57 k words, cutting the rarest inflections while keeping words people know.
 */
const DEFAULT_MIN_FREQUENCY = 20;

const { values } = parseArgs({
  options: { 'min-frequency': { type: 'string', default: String(DEFAULT_MIN_FREQUENCY) } },
});
const minFrequency = Number(values['min-frequency']);
if (!Number.isSafeInteger(minFrequency) || minFrequency < 0) {
  throw new Error(
    `--min-frequency must be a non-negative integer, got "${values['min-frequency']}"`,
  );
}

console.log('1. Sources');
const sources = await downloadSources();

console.log('2. Expansion, filters and union by region');
const collection = await collectRegionWords(sources.hunspell);

console.log(`3. Frequency (threshold ${minFrequency}) and whitelists`);
const frequencies = parseFrequencyList(await readFile(sources.frequencyList, 'utf8'));
const whitelists = await readWhitelists();
for (const { region, forms } of whitelists)
  console.log(`  whitelist.${region}.txt: ${forms.length} words`);
const words = selectWords(collection, frequencies, whitelists, minFrequency);
const inGeneral = words.filter((word) => matchesProfile(word.regions, 'general')).length;
console.log(`  ${words.length} words selected, ${inGeneral} in the general profile`);

// The database load comes in the next sub-step.
console.error('dictionary:load-words: database load not implemented yet.');
process.exit(1);
