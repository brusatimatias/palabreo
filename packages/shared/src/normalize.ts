// Text normalization (§6.5): the single source of truth for comparing words.
// Used by the dictionary pipeline, the board generator and every chat guess.

// Private-use character that holds the ñ while diacritics are stripped.
const ENYE_MARKER = '\uE000';
const ENYE_MARKER_PATTERN = new RegExp(ENYE_MARKER, 'g');

/**
 * Lowercases, strips accents and diaeresis, keeps ñ as a letter distinct from n,
 * and drops everything outside [a-zñ]. `canción → cancion`, `Ñandú → ñandu`.
 */
export function normalize(input: string): string {
  return (
    input
      // Compose first so a decomposed ñ (n + U+0303) is treated like a typed ñ.
      .normalize('NFC')
      .toLocaleLowerCase('es')
      .replaceAll(ENYE_MARKER, '')
      .replaceAll('ñ', ENYE_MARKER)
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(ENYE_MARKER_PATTERN, 'ñ')
      .replace(/[^a-zñ]/g, '')
  );
}
