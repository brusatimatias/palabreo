// Player rankings (§2 "Puntaje"): shared so the dashboard updates its live ranking from
// `word.found` with the same rule as the engine.
import type { Player, RankingEntry } from './protocol';

/**
 * Adds a hit to a ranking and keeps it sorted by points, highest first. The sort is stable, so
 * on a tie whoever got there first stays ahead. The entry takes the player's latest username.
 */
export function addPoints(
  ranking: readonly RankingEntry[],
  player: Player,
  points: number,
): RankingEntry[] {
  const current = ranking.find((entry) => entry.player.userId === player.userId);
  const updated: RankingEntry = {
    player,
    points: (current?.points ?? 0) + points,
    words: (current?.words ?? 0) + 1,
  };
  const others = ranking.filter((entry) => entry !== current);
  return [...others, updated].sort((a, b) => b.points - a.points);
}
