import { describe, expect, it } from 'vitest';
import {
  ALL_REGIONS_MASK,
  BOARD_ANSWER_COUNT,
  type BoardAnswer,
  answersForProfile,
  compareAnswers,
  isPlayableAnswerCount,
  isSubAnagram,
  letterSignature,
  playableAnswers,
  regionBit,
  regionsMask,
  subSignatures,
} from '../src/index';

const answer = (normalized: string, regions = ALL_REGIONS_MASK): BoardAnswer => ({
  normalized,
  display: normalized,
  regions,
});

describe('letterSignature', () => {
  it('sorts the letters, so anagrams share it', () => {
    expect(letterSignature('cantinero')).toBe('aceinnort');
    expect(letterSignature('ramas')).toBe(letterSignature('armas'));
  });

  it('keeps ñ apart from n, after z', () => {
    expect(letterSignature('caña')).toBe('aacñ');
    expect(letterSignature('caña')).not.toBe(letterSignature('cana'));
  });
});

describe('isSubAnagram', () => {
  it('accepts words formed with the seed letters', () => {
    expect(isSubAnagram('canto', 'cantinero')).toBe(true);
    expect(isSubAnagram('cantinero', 'cantinero')).toBe(true);
    expect(isSubAnagram('tinto', 'cantinero')).toBe(false);
  });

  it('uses each letter at most as many times as the seed has it', () => {
    expect(isSubAnagram('nene', 'cantinero')).toBe(false);
    expect(isSubAnagram('nena', 'nenas')).toBe(true);
    expect(isSubAnagram('nenas', 'nenas')).toBe(true);
    expect(isSubAnagram('nnn', 'nenas')).toBe(false);
  });

  it('treats ñ and n as different letters', () => {
    expect(isSubAnagram('caña', 'cana')).toBe(false);
    expect(isSubAnagram('cana', 'caña')).toBe(false);
    expect(isSubAnagram('año', 'señora')).toBe(true);
  });

  it('rejects words longer than the seed', () => {
    expect(isSubAnagram('ramas', 'rama')).toBe(false);
  });
});

describe('subSignatures', () => {
  it('lists every sub-multiset of 3 letters or more once', () => {
    // 4 distinct letters: C(4,3) + C(4,4) combinations.
    expect(subSignatures('amor').sort()).toEqual(['amo', 'amor', 'amr', 'aor', 'mor']);
  });

  it("doesn't repeat combinations when the signature repeats letters", () => {
    const subs = subSignatures(letterSignature('asadas'));
    expect(new Set(subs).size).toBe(subs.length);
    expect(subs).toContain('aaa');
    expect(subs).toContain('aaadss');
    expect(subs).not.toContain('aaaa');
  });

  it('honours the minimum length and keeps ñ as its own letter', () => {
    expect(subSignatures('aañ', 2).sort()).toEqual(['aa', 'aañ', 'añ']);
    expect(subSignatures('ab')).toEqual([]);
  });

  it('gives at most 2^9 combinations for a 9-letter seed', () => {
    expect(subSignatures('abcdefghi', 0)).toHaveLength(512);
    expect(subSignatures(letterSignature('cantinero'))).toHaveLength(346);
  });

  it('returns sorted signatures that match isSubAnagram', () => {
    const seed = 'cantinero';
    for (const sub of subSignatures(letterSignature(seed))) {
      expect(letterSignature(sub)).toBe(sub);
      expect(isSubAnagram(sub, seed)).toBe(true);
    }
  });
});

describe('compareAnswers', () => {
  it('orders by length, then alphabetically with ñ between n and o', () => {
    const sorted = ['ola', 'ñoa', 'noa', 'arma', 'ama', 'ñu']
      .map((w) => answer(w))
      .sort(compareAnswers);
    expect(sorted.map((a) => a.normalized)).toEqual(['ñu', 'ama', 'noa', 'ñoa', 'ola', 'arma']);
  });
});

describe('board eligibility', () => {
  const ES = regionBit('es_ES');
  const AR = regionBit('es_AR');
  const general = (count: number) =>
    Array.from({ length: count }, (_, i) => answer(`w${'a'.repeat(i + 3)}`));

  it('accepts 15 to 40 answers', () => {
    expect(isPlayableAnswerCount(BOARD_ANSWER_COUNT.min - 1)).toBe(false);
    expect(isPlayableAnswerCount(15)).toBe(true);
    expect(isPlayableAnswerCount(40)).toBe(true);
    expect(isPlayableAnswerCount(BOARD_ANSWER_COUNT.max + 1)).toBe(false);
  });

  it('filters answers by profile and keeps their order', () => {
    const answers = [
      answer('ama'),
      answer('che', AR),
      answer('vale', ES),
      answer('mate', regionsMask(['es_AR', 'es_UY'])),
    ];
    expect(answersForProfile(answers, 'general').map((a) => a.normalized)).toEqual(['ama']);
    expect(answersForProfile(answers, 'rioplatense').map((a) => a.normalized)).toEqual([
      'ama',
      'che',
      'mate',
    ]);
    expect(answersForProfile(answers, 'espana').map((a) => a.normalized)).toEqual(['ama', 'vale']);
    expect(answersForProfile(answers, 'todo')).toHaveLength(4);
  });

  it('gives the filtered answers when the board stays playable', () => {
    const answers = [...general(15), answer('che', AR)];
    expect(playableAnswers(answers, 'general')).toHaveLength(15);
    expect(playableAnswers(answers, 'rioplatense')).toHaveLength(16);
  });

  it('gives null when the profile leaves the board outside 15–40', () => {
    // 14 general answers: too few for general, enough with the regional word.
    const fewer = [...general(14), answer('che', AR)];
    expect(playableAnswers(fewer, 'general')).toBeNull();
    expect(playableAnswers(fewer, 'rioplatense')).toHaveLength(15);

    // 40 general answers plus a regional one: too many for the region.
    const more = [...general(40), answer('che', AR)];
    expect(playableAnswers(more, 'general')).toHaveLength(40);
    expect(playableAnswers(more, 'rioplatense')).toBeNull();
  });
});
