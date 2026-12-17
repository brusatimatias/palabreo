// Time-driven rules (§2): locks released by time, the round ending when time is up, and the
// deadlines the runtime arms its timer from. The server timer is the source of truth (§5.2).
import { releaseExpiredLocks } from './locks';
import { endRound } from './round';
import type { GameState, Transition } from './state';

/**
 * Applies everything due at `now`: expired locks are released and, when the deadline has
 * passed, the round ends. Calling it early, late or twice is safe.
 */
export function tick(state: GameState, now: number): Transition {
  const { round } = state;
  if (state.phase !== 'playing' || !round || round.endsAt === null) {
    return { state, events: [] };
  }
  if (now >= round.endsAt) return endRound(state, now);

  const { locks, events } = releaseExpiredLocks(round.locks, now);
  if (events.length === 0) return { state, events };
  return { state: { ...state, round: { ...round, locks } }, events };
}

/** When the level-end screen is over and the runtime should start the next round. */
export function isNextRoundDue(state: GameState, now: number): boolean {
  const nextRoundAt = state.levelEnd?.nextRoundAt;
  return state.phase === 'levelEnd' && nextRoundAt != null && now >= nextRoundAt;
}

/**
 * The next moment something happens on its own: the round deadline or a lock release while
 * playing, the next round during the level-end screen; null otherwise (paused, idle, over).
 */
export function nextDeadline(state: GameState): number | null {
  if (state.phase === 'levelEnd') return state.levelEnd?.nextRoundAt ?? null;
  const { round } = state;
  if (state.phase !== 'playing' || !round || round.endsAt === null) return null;
  return Math.min(
    round.endsAt,
    ...round.locks.flatMap((lock) => (lock.releasesAt === null ? [] : [lock.releasesAt])),
  );
}
