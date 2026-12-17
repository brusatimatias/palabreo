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
**GPL-3.0-or-later** or **MPL-1.1**. Palabreo uses the derived data under those terms; see also the
`NOTICE` file at the repository root.
