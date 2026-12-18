# @palabreo/dictionary

Offline pipeline that builds Palabreo's dictionary and boards. **It is not deployed**: it runs
locally and loads the data into the database given by `DATABASE_URL_UNPOOLED` (local Docker or
Neon's direct endpoint).

```sh
pnpm dictionary:download      # only fetch and verify the pinned sources (load-words does it too)
pnpm dictionary:load-words    # download, expand, merge and load the `words` table
pnpm dictionary:build-boards  # generate the `boards` table
```

Downloaded and intermediate files go to `packages/dictionary/data/` (ignored by git).

Sources are pinned in `src/sources.ts`: the RLA-ES release and the FrequencyWords commit, with the
SHA-256 of every file. A download that doesn't match its hash is rejected, so builds are
reproducible. Files already in `data/` are reused (delete the folder to start over). To move to a
new version, update the URLs and hashes together.

## Source and license

The words come from the Hunspell dictionaries of the **RLA-ES** project (Recursos Lingüísticos
Abiertos del Español), https://github.com/sbosio/rla-es, one variant per country.

RLA-ES is distributed under a triple license, at the user's choice: **LGPL-3.0-or-later**,
**GPL-3.0-or-later** or **MPL-1.1**. Palabreo uses release v2.9 under **LGPL-3.0-or-later**; see the
`NOTICE` file at the repository root. The derived tables are used by the game and not published as
a dataset (if they ever are, FrequencyWords' CC BY-SA 4.0 applies to them).

Word frequencies come from **FrequencyWords** by Hermit Dave (https://github.com/hermitdave/FrequencyWords),
built from the OpenSubtitles 2018 corpus. The data is licensed under **CC BY-SA 4.0**
(https://creativecommons.org/licenses/by-sa/4.0/). Palabreo uses it to drop rare words (the
frequency threshold) and to pick each word's visible form, and stores the adapted counts in
`words.frequency`.

## Pipeline

`pnpm dictionary:load-words` runs every step (§6.3):

1. Download the pinned sources (`src/download.ts`).
2. Expand each country's dictionary with `hunspell-reader` (`src/expand.ts`).
3. Keep lowercase Spanish words of 3 to 9 letters, which drops proper nouns and acronyms, and
   merge them by normalized form with a region bitmask (`src/words.ts`). Abbreviations that
   RLA-ES lists without their period (`pág`, `núm`, `etc`) are removed using
   `abbreviations.txt`, a list of abbreviations only, never a content filter.
4. Apply the frequency threshold, add the regional whitelists and pick each word's `display`,
   the most frequent visible form (`src/frequency.ts`, `src/whitelists.ts`, `src/select.ts`).
5. Print a report by profile, country and length (`src/report.ts`).
6. Replace the `words` table with TRUNCATE + COPY in one transaction, over
   `DATABASE_URL_UNPOOLED` (`src/load.ts`, required: the pooled URL is refused). Run the server
   migrations first. Boards keep their own copy of the answers: run
   `pnpm dictionary:build-boards` again afterwards so they match the new word list.

Options: `--min-frequency=N` (default 20) and `--dry-run` (everything but the database load), e.g.
`pnpm dictionary:load-words --dry-run --min-frequency=50`.

## Boards

`pnpm dictionary:build-boards` reads `words` and generates the boards (§6.4):

1. Words are grouped by letter signature, their sorted letters (`letterSignature` in `shared`):
   a group is a set of anagrams.
2. Every group of 6 to 9 letters with a word valid in the `general` profile gives one candidate
   board, seeded by the group's most frequent `general` word. Anagram seeds would be the same
   board twice, so each set of letters gives one board. On a rebuild, a board keeps the seed it
   already has while that word is still a `general` member of the group.
3. A candidate's answers are the words of every sub-signature of 3 letters or more
   (`subSignatures`, at most 2^9 lookups per seed), each with its region bitmask, sorted in
   slot order. The candidate becomes a board when 15 to 40 of its answers are valid for
   `general`.
4. A report prints the boards per seed length, how many stay playable under each named profile,
   and any length below the target of 300.
5. The `boards` table is updated in one transaction over `DATABASE_URL_UNPOOLED`
   (`src/load-boards.ts`): boards are upserted by seed, so the ones that survive a rebuild keep
   their id and the channels' 30-day history in `played_boards`, and boards that are no longer
   generated are deleted. Deleting a board deletes its history too, so the load refuses an
   empty result and one under half of the stored boards unless `--allow-shrink` is given.

Options: `--dry-run` (build and report without writing) and `--allow-shrink`.
