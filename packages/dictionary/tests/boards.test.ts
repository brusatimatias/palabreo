// Board generation over a synthetic dictionary (§6.4): seeds from `general`, sub-anagrams across
// every word with their bitmasks, the 15–40 rule counted on `general`, one board per letter set.
import { ALL_REGIONS_MASK, regionBit } from '@palabreo/shared';
import { describe, expect, it } from 'vitest';
import { buildBoards } from '../src/boards';
import { buildBoardsReport } from '../src/report';
import type { WordRecord } from '../src/select';

const AR = regionBit('es_AR');

const word = (normalized: string, regions = ALL_REGIONS_MASK, frequency = 1): WordRecord => ({
  normalized,
  display: normalized,
  regions,
  frequency,
});

/** Every combination of `size` letters of `letters`, in order. */
function combinations(letters: string, size: number): string[] {
  if (size === 0) return [''];
  if (letters.length < size) return [];
  const [first, ...rest] = letters;
  const tail = rest.join('');
  return [...combinations(tail, size - 1).map((c) => first + c), ...combinations(tail, size)];
}

const threeLetterWords = (letters: string, regions?: number) =>
  combinations(letters, 3).map((c) => word(c, regions));

describe('buildBoards', () => {
  it('keeps a general seed with 15–40 general answers, sorted, with their bitmasks', () => {
    const words = [
      word('abcdef', ALL_REGIONS_MASK, 5),
      ...threeLetterWords('abcdef'),
      word('fab', AR),
    ];
    const [board, ...rest] = buildBoards(words);

    expect(rest).toEqual([]);
    expect(board).toMatchObject({ seed: 'abcdef', displayLetters: 'abcdef', length: 6 });
    // 20 three-letter words, the regional one and the seed itself.
    expect(board?.answers).toHaveLength(22);
    expect(board?.answers[0]).toEqual({
      normalized: 'abc',
      display: 'abc',
      regions: ALL_REGIONS_MASK,
    });
    expect(board?.answers.find((a) => a.normalized === 'fab')?.regions).toBe(AR);
    expect(board?.answers.at(-1)?.normalized).toBe('abcdef');
  });

  it('counts only general answers for the 15–40 range', () => {
    // 14 general words + the seed = 15: playable; the regional words don't push it over 40.
    const general = threeLetterWords('abcdef').slice(0, 14);
    const regional = combinations('abcdef', 4).map((c) => word(c, AR));
    const [board] = buildBoards([word('abcdef'), ...general, ...regional]);
    expect(board?.answers).toHaveLength(15 + regional.length);

    // One general word fewer: out.
    expect(buildBoards([word('abcdef'), ...general.slice(1), ...regional])).toEqual([]);
  });

  it('drops seeds with more than 40 general answers', () => {
    // 7 letters: 35 three-letter + 35 four-letter words.
    const words = [
      word('abcdefg'),
      ...threeLetterWords('abcdefg'),
      ...combinations('abcdefg', 4).map((c) => word(c)),
    ];
    expect(buildBoards(words).filter((b) => b.length === 7)).toEqual([]);
  });

  it('only takes seeds from the general profile', () => {
    expect(buildBoards([word('abcdef', AR), ...threeLetterWords('abcdef')])).toEqual([]);
  });

  it('only takes seeds of 6 to 9 letters', () => {
    expect(buildBoards([word('abcde'), ...threeLetterWords('abcde')])).toEqual([]);
  });

  it('makes one board per set of letters, seeded by its most frequent general word', () => {
    const words = [
      word('abcdef', ALL_REGIONS_MASK, 10),
      word('fedcba', ALL_REGIONS_MASK, 50),
      // Most frequent of all, but not general: it can't be the seed.
      word('bacdef', AR, 900),
      ...threeLetterWords('abcdef'),
    ];
    const boards = buildBoards(words);

    expect(boards).toHaveLength(1);
    expect(boards[0]?.seed).toBe('fedcba');
    expect(boards[0]?.answers.slice(-3).map((a) => a.normalized)).toEqual([
      'abcdef',
      'bacdef',
      'fedcba',
    ]);
  });

  it('keeps the stored seed while it is still a general word of the group', () => {
    const words = [
      word('abcdef', ALL_REGIONS_MASK, 10),
      word('fedcba', ALL_REGIONS_MASK, 50),
      word('bacdef', AR, 900),
      ...threeLetterWords('abcdef'),
    ];
    expect(buildBoards(words, new Map([['abcdef', 'abcdef']]))[0]?.seed).toBe('abcdef');
    // No longer general, or gone from the dictionary: back to the most frequent general word.
    expect(buildBoards(words, new Map([['abcdef', 'bacdef']]))[0]?.seed).toBe('fedcba');
    expect(buildBoards(words, new Map([['abcdef', 'cabdef']]))[0]?.seed).toBe('fedcba');
  });

  it('breaks frequency ties alphabetically', () => {
    const boards = buildBoards([word('fedcba'), word('abcdef'), ...threeLetterWords('abcdef')]);
    expect(boards[0]?.seed).toBe('abcdef');
  });

  it('sorts the boards by length and seed', () => {
    const words = [
      word('ghijklm'),
      ...threeLetterWords('ghijklm').slice(0, 20),
      word('nopqrs'),
      ...threeLetterWords('nopqrs'),
      word('abcdef'),
      ...threeLetterWords('abcdef'),
    ];
    expect(buildBoards(words).map((b) => b.seed)).toEqual(['abcdef', 'nopqrs', 'ghijklm']);
  });
});

describe('buildBoardsReport', () => {
  it('reports boards per length, playable boards per profile and missing lengths', () => {
    const words = [word('abcdef'), ...threeLetterWords('abcdef').slice(0, 14), word('fab', AR)];
    const report = buildBoardsReport(buildBoards(words));

    expect(report).toContain('Boards: 1');
    expect(report).toContain('  6: 1');
    expect(report).toContain('  General: 1 / 0 / 0 / 0');
    expect(report).toContain('  Rioplatense: 1 / 0 / 0 / 0');
    expect(report).toContain('  España: 1 / 0 / 0 / 0');
    expect(report.at(-1)).toBe('Below the target of 300: 6, 7, 8, 9 letters.');
  });
});
