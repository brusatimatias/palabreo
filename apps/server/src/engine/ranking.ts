// Player rankings (§2 "Puntaje"): the game ranking and each level's scores. `addPoints` lives
// in `@palabreo/shared` so the dashboard applies the same rule.
import type { RankingEntry } from '@palabreo/shared';

export { addPoints } from '@palabreo/shared';

export function topEntries(ranking: readonly RankingEntry[], count: number): RankingEntry[] {
  return ranking.slice(0, count);
}
