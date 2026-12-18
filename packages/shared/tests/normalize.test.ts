import { describe, expect, it } from 'vitest';
import { normalize } from '../src/index';

describe('normalize', () => {
  // Mandatory cases from §6.5.
  it.each([
    ['canción', 'cancion'],
    ['PINGÜINO', 'pinguino'],
    ['Ñandú', 'ñandu'],
    ['¡Hola!', 'hola'],
  ])('%s → %s', (input, expected) => {
    expect(normalize(input)).toBe(expected);
  });

  it('keeps ñ distinct from n', () => {
    expect(normalize('año')).toBe('año');
    expect(normalize('año')).not.toBe(normalize('ano'));
  });

  it('strips every Spanish accent and diaeresis', () => {
    expect(normalize('ÁÉÍÓÚÜáéíóúü')).toBe('aeiouuaeiouu');
  });

  it('treats a decomposed ñ (n + combining tilde) like a typed one', () => {
    expect(normalize('año')).toBe('año');
    expect(normalize('ÃÑO')).toBe('año');
  });

  it('drops digits, spaces, punctuation and emoji', () => {
    expect(normalize(' sol 123 ☀️ ¿qué? ')).toBe('solque');
  });

  it('drops letters outside the Spanish alphabet after removing their marks', () => {
    expect(normalize('façade')).toBe('facade');
    expect(normalize('straße')).toBe('strae');
  });

  it('is idempotent', () => {
    const once = normalize('¡PINGÜINO Ñandú!');
    expect(normalize(once)).toBe(once);
  });

  it('returns an empty string when nothing is left', () => {
    expect(normalize('!!! 42')).toBe('');
  });
});
