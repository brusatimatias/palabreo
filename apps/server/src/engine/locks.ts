// Locks (§2 "Candados"): a player who hits can't hit again until 15 s pass (configurable, 0
// disables them) or 2 other distinct players hit, whichever comes first.
import { LOCK_RELEASE_HITS, type Player } from '@palabreo/shared';
import type { EngineEvent, PlayerLock } from './state';

type LockUpdate = { locks: PlayerLock[]; events: EngineEvent[] };

export function hasLock(locks: readonly PlayerLock[], userId: string): boolean {
  return locks.some((lock) => lock.player.userId === userId);
}

/** Releases the running locks whose time is up (paused locks have no release time). */
export function releaseExpiredLocks(locks: readonly PlayerLock[], now: number): LockUpdate {
  const events: EngineEvent[] = [];
  const kept = locks.filter((lock) => {
    const expired = lock.releasesAt !== null && lock.releasesAt <= now;
    if (expired) events.push({ type: 'lock.released', player: lock.player });
    return !expired;
  });
  return { locks: kept, events };
}

/**
 * Counts a hit by `player` towards every other lock, releasing those that reach 2 distinct
 * players, then locks `player` for `lockSeconds` (none when it is 0).
 */
export function applyHitToLocks(
  locks: readonly PlayerLock[],
  player: Player,
  lockSeconds: number,
  now: number,
): LockUpdate {
  const events: EngineEvent[] = [];
  const kept: PlayerLock[] = [];
  for (const lock of locks) {
    const hitsBy =
      lock.player.userId === player.userId || lock.hitsBy.includes(player.userId)
        ? lock.hitsBy
        : [...lock.hitsBy, player.userId];
    if (hitsBy.length >= LOCK_RELEASE_HITS) {
      events.push({ type: 'lock.released', player: lock.player });
    } else {
      kept.push(hitsBy === lock.hitsBy ? lock : { ...lock, hitsBy });
    }
  }

  if (lockSeconds > 0) {
    const releasesAt = now + lockSeconds * 1000;
    kept.push({ player, releasesAt, remainingMs: null, hitsBy: [] });
    events.push({ type: 'lock.added', player, releasesAt, serverNow: now });
  }
  return { locks: kept, events };
}
