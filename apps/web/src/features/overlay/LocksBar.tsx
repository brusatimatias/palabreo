import { copy } from '../../copy';
import { LockChip } from '../../design/LockChip';
import { LOCKS_VISIBLE_MAX, lockProgress } from './progress';
import type { OverlayLock } from './state';
import styles from './LocksBar.module.css';

export type LocksBarProps = { locks: OverlayLock[]; now: number; clockOffset: number };

/** Locked players (§7.5): up to 6 chips, the rest as "+N". Keeps its height when empty. */
export function LocksBar({ locks, now, clockOffset }: LocksBarProps) {
  const visible = locks.slice(0, LOCKS_VISIBLE_MAX);
  const hidden = locks.length - visible.length;

  return (
    <div className={styles.bar} role="list" aria-label={copy.locks.bar}>
      {visible.map((lock) => (
        <div key={lock.player.userId} role="listitem" className={styles.item}>
          <LockChip player={lock.player.username} progress={lockProgress(lock, now, clockOffset)} />
        </div>
      ))}
      {hidden > 0 && (
        <span role="listitem" className={styles.more} aria-label={copy.locks.moreLabel(hidden)}>
          {copy.locks.more(hidden)}
        </span>
      )}
    </div>
  );
}
