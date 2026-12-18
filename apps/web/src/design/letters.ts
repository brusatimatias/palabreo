import { LETTER_SCORES, normalize } from '@palabreo/shared';

/** Splits a word into the letters shown on tiles, uppercased the Spanish way (ñ → Ñ). */
export function tileLetters(word: string): string[] {
  return Array.from(word.normalize('NFC').toLocaleUpperCase('es'));
}

/**
 * Point value of a shown letter (`Á` counts as `a`, §2 "Puntaje"), from the shared
 * scoring table. Undefined for anything that isn't a single scorable letter.
 */
export function tilePoints(letter: string): number | undefined {
  const normalized = normalize(letter);
  return [...normalized].length === 1 ? LETTER_SCORES[normalized] : undefined;
}

/** Player names in answer slots are cut to 14 characters, ellipsis included (§7.5). */
export const PLAYER_NAME_MAX = 14;

export function truncateName(name: string, max = PLAYER_NAME_MAX): string {
  const characters = Array.from(name);
  return characters.length <= max ? name : `${characters.slice(0, max - 1).join('')}…`;
}
