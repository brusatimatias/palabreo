import { describe, expect, it } from 'vitest';
import { PLAYER_NAME_MAX, tileLetters, tilePoints, truncateName } from '../../src/design/letters';

describe('tileLetters', () => {
  it('uppercases each letter and keeps accents and ñ', () => {
    expect(tileLetters('canción')).toEqual(['C', 'A', 'N', 'C', 'I', 'Ó', 'N']);
    expect(tileLetters('ñandú')).toEqual(['Ñ', 'A', 'N', 'D', 'Ú']);
  });

  it('composes decomposed accents into one letter', () => {
    expect(tileLetters('n\u0303u')).toEqual(['Ñ', 'U']);
    expect(tileLetters('pingu\u0308ino')).toEqual(['P', 'I', 'N', 'G', 'Ü', 'I', 'N', 'O']);
  });
});

describe('tilePoints', () => {
  it('reads the shared scoring table, accents counting as the plain letter', () => {
    expect(tilePoints('A')).toBe(1);
    expect(tilePoints('Á')).toBe(1);
    expect(tilePoints('Ü')).toBe(1);
    expect(tilePoints('Ñ')).toBe(8);
    expect(tilePoints('n')).toBe(1);
    expect(tilePoints('z')).toBe(10);
  });

  it('is undefined for anything that is not one scorable letter', () => {
    expect(tilePoints('?')).toBeUndefined();
    expect(tilePoints('')).toBeUndefined();
    expect(tilePoints('ab')).toBeUndefined();
    expect(tilePoints('7')).toBeUndefined();
  });
});

describe('truncateName', () => {
  it('keeps names up to the limit', () => {
    expect(truncateName('juli')).toBe('juli');
    expect(truncateName('a'.repeat(PLAYER_NAME_MAX))).toBe('a'.repeat(PLAYER_NAME_MAX));
  });

  it('cuts longer names to the limit, ellipsis included', () => {
    const cut = truncateName('un_nombre_larguisimo');
    expect(cut).toBe('un_nombre_lar…');
    expect(Array.from(cut)).toHaveLength(PLAYER_NAME_MAX);
  });

  it('counts code points, not UTF-16 units', () => {
    expect(truncateName('😀'.repeat(PLAYER_NAME_MAX))).toBe('😀'.repeat(PLAYER_NAME_MAX));
    expect(truncateName('😀'.repeat(20))).toBe(`${'😀'.repeat(13)}…`);
  });
});
