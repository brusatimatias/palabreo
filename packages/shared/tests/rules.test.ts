import { describe, expect, it } from 'vitest';
import {
  LEVEL_END_MS,
  goalCount,
  percentRoundedUp,
  seedLengthForLevel,
  starsFor,
} from '../src/index';

describe('goalCount', () => {
  it('takes the goal percentage of the answers, rounded up', () => {
    expect(goalCount(15, 60)).toBe(9);
    expect(goalCount(16, 60)).toBe(10); // 9.6
    expect(goalCount(40, 30)).toBe(12);
    expect(goalCount(17, 100)).toBe(17);
  });

  it('uses integer math: exact products are not pushed up by float error', () => {
    // 0.07 * 100 = 7.000000000000001 in floating point.
    expect(percentRoundedUp(100, 7)).toBe(7);
    expect(percentRoundedUp(29, 100)).toBe(29);
    expect(percentRoundedUp(1, 1)).toBe(1);
  });
});

describe('seedLengthForLevel', () => {
  it('grows one letter every 3 levels, from 6 up to 9', () => {
    const lengths = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 50].map(seedLengthForLevel);
    expect(lengths).toEqual([6, 6, 6, 7, 7, 7, 8, 8, 8, 9, 9, 9]);
  });

  it('rejects levels below 1 or not whole', () => {
    expect(() => seedLengthForLevel(0)).toThrow();
    expect(() => seedLengthForLevel(1.5)).toThrow();
  });
});

describe('starsFor', () => {
  it('gives 0 below the goal, 1 at the goal, 2 at 80 % and 3 with every answer', () => {
    // 20 answers, goal 12 (60 %), 2 stars at 16.
    expect(starsFor(11, 20, 12)).toBe(0);
    expect(starsFor(12, 20, 12)).toBe(1);
    expect(starsFor(15, 20, 12)).toBe(1);
    expect(starsFor(16, 20, 12)).toBe(2);
    expect(starsFor(19, 20, 12)).toBe(2);
    expect(starsFor(20, 20, 12)).toBe(3);
  });

  it('rounds the 80 % threshold up', () => {
    // 80 % of 17 = 13.6 → 14.
    expect(starsFor(13, 17, 11)).toBe(1);
    expect(starsFor(14, 17, 11)).toBe(2);
  });

  it('gives at least 2 stars when a goal above 80 % is reached', () => {
    expect(starsFor(18, 20, 18)).toBe(2);
    expect(starsFor(17, 20, 18)).toBe(0);
  });
});

it('shows the level-end screen for 8 s', () => {
  expect(LEVEL_END_MS).toBe(8000);
});
