// Abbreviations excluded from the dictionary (§6.3, step 4): `abbreviations.txt`.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { acceptForm } from './words';

export const ABBREVIATIONS_FILE = fileURLToPath(new URL('../abbreviations.txt', import.meta.url));

/** Parses the list: one visible form per line, `#` comments. Invalid lines are an error. */
export function parseAbbreviations(text: string): string[] {
  const forms: string[] = [];
  text.split('\n').forEach((raw, index) => {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) return;
    const form = acceptForm(line);
    if (form === null) {
      throw new Error(`abbreviations.txt:${index + 1}: "${line}" isn't a valid word form`);
    }
    forms.push(form);
  });
  return forms;
}

export async function readAbbreviations(path: string = ABBREVIATIONS_FILE): Promise<string[]> {
  return parseAbbreviations(await readFile(path, 'utf8'));
}
