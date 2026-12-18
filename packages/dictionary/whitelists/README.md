# Regional whitelists

Manual additions to the dictionary, one file per region: `whitelist.<code>.txt`, with the codes
of `packages/shared/src/regions.ts` (e.g. `whitelist.es_AR.txt`). Use them for voseo, lunfardo
and regionalisms that the RLA-ES Hunspell dictionaries lack, or that the frequency threshold
drops (docs/SPEC.md §6.3).

- One word per line, in its visible form: lowercase, with its accents (`querés`, not `queres`).
- 3 to 9 letters, Spanish letters only. An invalid line stops the pipeline, naming the file and
  line.
- Blank lines and `#` comments are ignored.
- Each word gets the file's region bit and skips the frequency threshold for that region.
- A file named after an unknown region is an error.
