// `pnpm dictionary:build-boards` — board generation (docs/SPEC.md §6.4): read `words`, take the
// `general` words of 6–9 letters as seeds, compute their sub-anagrams across the whole table and
// keep the seeds with 15–40 answers for `general`. Run it after every `load-words`.
//
// Options:
//   --dry-run       build the boards and print the report, without writing them
//   --allow-shrink  write even if the new set is less than half of the stored one (deleted
//                   boards lose their play history)
import { parseArgs } from 'node:util';
import { buildBoards } from './boards';
import { unpooledDatabaseUrl } from './database-url';
import { loadBoards, readBoardSeeds, readWords } from './load-boards';
import { buildBoardsReport } from './report';

const { values } = parseArgs({
  options: {
    'dry-run': { type: 'boolean', default: false },
    'allow-shrink': { type: 'boolean', default: false },
  },
});
const databaseUrl = unpooledDatabaseUrl('read the words and write the boards');

console.log('1. Reading `words` and the stored boards');
const words = await readWords(databaseUrl);
if (words.length === 0)
  throw new Error('`words` is empty: run `pnpm dictionary:load-words` first.');
const storedSeeds = await readBoardSeeds(databaseUrl);
console.log(`  ${words.length} words, ${storedSeeds.size} boards already stored`);

console.log('2. Building boards');
const startedAt = performance.now();
const boards = buildBoards(words, storedSeeds);
console.log(`  done in ${((performance.now() - startedAt) / 1000).toFixed(1)} s`);
for (const line of buildBoardsReport(boards)) console.log(`  ${line}`);

if (values['dry-run']) {
  console.log('Dry run: the boards were not written.');
} else {
  console.log('3. Writing `boards`');
  const result = await loadBoards(databaseUrl, boards, { allowShrink: values['allow-shrink'] });
  console.log(
    `  ${result.inserted} inserted, ${result.updated} updated, ${result.deleted} deleted; ` +
      `${result.rows} rows, table size ${result.tableSize}`,
  );
}
