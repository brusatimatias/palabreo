// Game rule numbers (§2 "Ronda", "Candados"), shared by the engine, the board builder and the
// clients so a threshold is never computed two different ways.
import { SEED_LENGTH } from './board';

/** How long the level-end screen stays before the next level starts (§2). */
export const LEVEL_END_MS = 8_000;

/** Percentage of the answers needed for 2 stars, rounded up like the goal (§2). */
export const TWO_STARS_PERCENT = 80;

/** Distinct other players whose hits release a lock (§2 "Candados"). */
export const LOCK_RELEASE_HITS = 2;

/** `percent` of `total`, rounded up, in integer math (no floating-point surprises at .5). */
export function percentRoundedUp(total: number, percent: number): number {
  return Math.floor((total * percent + 99) / 100);
}

/** Answers needed to pass a level: `goalPercent` of the answers, rounded up (§2). */
export function goalCount(totalAnswers: number, goalPercent: number): number {
  return percentRoundedUp(totalAnswers, goalPercent);
}

/**
 * Seed length for a level (§2): 1–3 → 6 letters, 4–6 → 7, 7–9 → 8, 10 onwards → 9.
 */
export function seedLengthForLevel(level: number): number {
  if (!Number.isInteger(level) || level < 1) throw new Error(`Invalid level ${level}`);
  return Math.min(SEED_LENGTH.min + Math.floor((level - 1) / 3), SEED_LENGTH.max);
}

/**
 * Stars for a finished round (§2): 0 below the goal, 1 at the goal, 2 at 80 % of the answers
 * (rounded up), 3 with every answer. A goal above 80 % gives at least 2 stars when reached.
 */
export function starsFor(found: number, total: number, goal: number): 0 | 1 | 2 | 3 {
  if (found < goal) return 0;
  if (found >= total) return 3;
  if (found >= percentRoundedUp(total, TWO_STARS_PERCENT)) return 2;
  return 1;
}
