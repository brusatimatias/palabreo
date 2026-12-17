import { msUntil } from './clock';
import type { OverlayLock } from './state';

/** Share of a lock still to run (1 → 0), for its ring; frozen while paused. */
export function lockProgress(lock: OverlayLock, now: number, clockOffset: number): number {
  if (lock.durationMs <= 0) return 0;
  const left =
    lock.releasesAt !== null ? msUntil(lock.releasesAt, now, clockOffset) : (lock.remainingMs ?? 0);
  return Math.min(1, left / lock.durationMs);
}

/** Lock chips shown before the rest collapse into "+N" (§7.5). */
export const LOCKS_VISIBLE_MAX = 6;
