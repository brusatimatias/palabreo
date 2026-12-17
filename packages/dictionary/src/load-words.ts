// `pnpm dictionary:load-words` — offline pipeline (docs/SPEC.md §6.3): download RLA-ES →
// expand → filters → union with region bitmasks → frequency → regional whitelists → load `words`.
//
// Options:
//   --min-frequency=N  occurrences in FrequencyWords a word needs to get in (default 20)
//   --dry-run          run everything and print the report, without touching the database
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { readAbbreviations } from './abbreviations';
import { downloadSources } from './download';
import { collectRegionWords } from './expand';
import { parseFrequencyList } from './frequency';
import { loadWords } from './load';
import { buildReport } from './report';
import { selectWords } from './select';
import { readWhitelists } from './whitelists';
import { excludeForms } from './words';

/**
 * Default frequency threshold, chosen on the real data (2026-12-17): at 20 the dictionary keeps
 * ~57 k words, cutting the rarest inflections while keeping words people know.
 */
const DEFAULT_MIN_FREQUENCY = 20;

const { values } = parseArgs({
  options: {
    'min-frequency': { type: 'string', default: String(DEFAULT_MIN_FREQUENCY) },
    'dry-run': { type: 'boolean', default: false },
  },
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
const abbreviations = await readAbbreviations();
const dropped = excludeForms(collection, abbreviations);
console.log(`  ${abbreviations.length} abbreviations excluded (${dropped} words dropped)`);

console.log(`3. Frequency (threshold ${minFrequency}) and whitelists`);
const frequencies = parseFrequencyList(await readFile(sources.frequencyList, 'utf8'));
const whitelists = await readWhitelists();
for (const { region, forms } of whitelists)
  console.log(`  whitelist.${region}.txt: ${forms.length} words`);
const words = selectWords(collection, frequencies, whitelists, minFrequency);
for (const line of buildReport(words)) console.log(`  ${line}`);

if (values['dry-run']) {
  console.log('Dry run: the database was not touched.');
} else {
  // Direct endpoint only: COPY and a long transaction don't work through Neon's pooler (§12).
  const databaseUrl = process.env.DATABASE_URL_UNPOOLED;
  if (!databaseUrl) throw new Error('Set DATABASE_URL_UNPOOLED to load the words.');
  if (new URL(databaseUrl).hostname.includes('-pooler')) {
    throw new Error("DATABASE_URL_UNPOOLED points to Neon's pooler: use the direct endpoint.");
  }
  console.log('4. Loading `words`');
  const { rows, tableSize } = await loadWords(databaseUrl, words);
  console.log(`  ${rows} rows loaded, table size ${tableSize}`);
}
