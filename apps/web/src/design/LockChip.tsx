import { copy } from '../copy';
import { cx } from './cx';
import { truncateName } from './letters';
import styles from './LockChip.module.css';
import { usePlayerName } from './playerName';

export type LockChipProps = {
  /** Display name of the locked player. */
  player: string;
  /**
   * Share of the lock still to run: 1 when it starts, 0 when it is released. The game
   * updates it on each clock tick; the ring transitions linearly between updates.
   */
  progress: number;
  className?: string;
};

/** Lock chip of the locks bar (§7.5): 🔒 + name, with a ring that empties until release. */
export function LockChip({ player, progress, className }: LockChipProps) {
  const showName = usePlayerName();
  const remaining = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;

  return (
    <span
      role="img"
      aria-label={copy.locks.locked(showName(player))}
      className={cx(styles.chip, className)}
    >
      <svg className={styles.ring} viewBox="0 0 20 20" aria-hidden="true">
        <circle className={styles.track} cx="10" cy="10" r="8" />
        <circle
          className={styles.remaining}
          cx="10"
          cy="10"
          r="8"
          pathLength={1}
          style={{ strokeDashoffset: 1 - remaining }}
        />
      </svg>
      <span aria-hidden="true">🔒</span>
      <span className={styles.name} aria-hidden="true">
        {showName(truncateName(player))}
      </span>
    </span>
  );
}
