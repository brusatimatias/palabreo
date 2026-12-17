// `pnpm dictionary:load-words` — offline pipeline (docs/SPEC.md §6.3): download RLA-ES →
// expand → filters → union with region bitmasks → frequency → regional whitelists → load `words`.
import { downloadSources } from './download';
import { collectRegionWords } from './expand';

console.log('1. Sources');
const sources = await downloadSources();

console.log('2. Expansion, filters and union by region');
await collectRegionWords(sources.hunspell);

// Frequency, whitelists and the database load come in the next sub-steps.
console.error('dictionary:load-words: frequency filter and database load not implemented yet.');
process.exit(1);
