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
   migrations first. Word ids change on every load: run `pnpm dictionary:build-boards` again
   afterwards so the boards match the new word list.

Options: `--min-frequency=N` (default 20) and `--dry-run` (everything but the database load), e.g.
`pnpm dictionary:load-words --dry-run --min-frequency=50`.
