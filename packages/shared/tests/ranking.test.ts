import { describe, expect, it } from 'vitest';
import { addPoints, type RankingEntry } from '../src/index';

const juli = { userId: 'u1', username: 'juli' };
const pepe = { userId: 'u2', username: 'pepe' };

describe('addPoints', () => {
  it('adds a new player and accumulates points and words', () => {
    let ranking: RankingEntry[] = addPoints([], juli, 5);
    ranking = addPoints(ranking, juli, 8);
    expect(ranking).toEqual([{ player: juli, points: 13, words: 2 }]);
  });

  it('keeps the ranking sorted, earlier players first on a tie', () => {
    let ranking = addPoints([], juli, 5);
    ranking = addPoints(ranking, pepe, 5);
    expect(ranking.map((entry) => entry.player.username)).toEqual(['juli', 'pepe']);
    ranking = addPoints(ranking, pepe, 1);
    expect(ranking.map((entry) => entry.player.username)).toEqual(['pepe', 'juli']);
  });

  it('takes the latest username and leaves the input untouched', () => {
    const before = addPoints([], juli, 5);
    const after = addPoints(before, { userId: 'u1', username: 'juli_ok' }, 5);
    expect(after[0]?.player.username).toBe('juli_ok');
    expect(before).toEqual([{ player: juli, points: 5, words: 1 }]);
  });
});
