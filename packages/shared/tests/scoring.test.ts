import { describe, expect, it } from 'vitest';
import { LETTER_SCORES, letterScore, scoreWord } from '../src/index';

describe('LETTER_SCORES', () => {
  it('covers exactly a–z plus ñ', () => {
    const letters = Object.keys(LETTER_SCORES).sort();
    expect(letters).toEqual([...'abcdefghijklmnopqrstuvwxyzñ'].sort());
  });

  it.each([
    [1, 'aeoisnrult'],
    [2, 'dg'],
    [3, 'cbmp'],
    [4, 'hfvy'],
    [5, 'q'],
    [8, 'jñx'],
    [10, 'zkw'],
  ])('gives %i points to "%s"', (points, letters) => {
    for (const letter of letters) expect(letterScore(letter)).toBe(points);
  });

  it('rejects letters that are not normalized', () => {
    expect(() => letterScore('á')).toThrow();
    expect(() => letterScore('A')).toThrow();
  });
});

describe('scoreWord', () => {
  it('adds up the letter values', () => {
    // s1 o1 l1
    expect(scoreWord('sol', 7)).toEqual({ points: 3, isFullWord: false });
    // c3 a1 n1 c3 i1 o1 n1
    expect(scoreWord('cancion', 9)).toEqual({ points: 11, isFullWord: false });
  });

  it('doubles a word that uses every letter of the seed', () => {
    expect(scoreWord('cancion', 7)).toEqual({ points: 22, isFullWord: true });
  });

  it('counts ñ as one 8-point letter', () => {
    // a1 ñ8 o1
    expect(scoreWord('año', 6)).toEqual({ points: 10, isFullWord: false });
    // (p3 a1 ñ8 u1 e1 l1 o1) × 2
    expect(scoreWord('pañuelo', 7)).toEqual({ points: 32, isFullWord: true });
  });
});
