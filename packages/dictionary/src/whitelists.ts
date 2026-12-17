// Step 6 of the pipeline (§6.3): manual additions per region, in
// `packages/dictionary/whitelists/whitelist.<code>.txt` (e.g. whitelist.es_AR.txt) for voseo,
// lunfardo and regionalisms that Hunspell lacks or the frequency filter would drop.
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { REGION_CODES, type RegionCode } from '@palabreo/shared';
import { acceptForm } from './words';

export const WHITELISTS_DIR = fileURLToPath(new URL('../whitelists', import.meta.url));

export type Whitelist = { region: RegionCode; forms: string[] };

/**
 * Parses a whitelist: one word per line in its visible form (with accents), lowercase.
 * Blank lines and `#` comments are ignored. An invalid word is an error, not a silent skip,
 * so a typo in the file doesn't go unnoticed.
 */
export function parseWhitelist(region: RegionCode, text: string): Whitelist {
  const forms: string[] = [];
  text.split('\n').forEach((raw, index) => {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) return;
    const form = acceptForm(line);
    if (form === null) {
      throw new Error(
        `whitelist.${region}.txt:${index + 1}: "${line}" isn't a valid word ` +
          '(lowercase Spanish letters only, 3 to 9 of them)',
      );
    }
    forms.push(form);
  });
  return { region, forms };
}

/**
 * Reads every `whitelist.<code>.txt` in the folder. A file for an unknown region code is an
 * error: its words would otherwise be silently ignored.
 */
export async function readWhitelists(dir: string = WHITELISTS_DIR): Promise<Whitelist[]> {
  if (!existsSync(dir)) return [];
  const known = new Set<string>(REGION_CODES.map((region) => `whitelist.${region}.txt`));
  const unknown = (await readdir(dir)).filter(
    (name) => name.startsWith('whitelist.') && !known.has(name),
  );
  if (unknown.length > 0) {
    throw new Error(`Whitelists for unknown regions: ${unknown.join(', ')}`);
  }

  const whitelists: Whitelist[] = [];
  for (const region of REGION_CODES) {
    const path = `${dir}/whitelist.${region}.txt`;
    if (existsSync(path)) whitelists.push(parseWhitelist(region, await readFile(path, 'utf8')));
  }
  return whitelists;
}
