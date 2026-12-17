import { getRegionProfile, type OverlayLayout, type RegionProfileId } from '@palabreo/shared';
import { copy } from '../../copy';
import { Badge } from '../../design/Badge';
import { cx } from '../../design/cx';
import { formatClock, LOW_TIME_MS } from './layout';
import styles from './Hud.module.css';

export type HudProps = {
  layout: OverlayLayout;
  level: number;
  region: RegionProfileId;
  /** Time left in the round, already converted to local time. */
  timeLeftMs: number;
  found: number;
  total: number;
  goal: number;
  goalReached: boolean;
  /** Paused: the timer stays still (no pulse) behind the veil. */
  paused: boolean;
};

/** Top bar (§7.5): level, region, timer and progress towards the goal. */
export function Hud({
  layout,
  level,
  region,
  timeLeftMs,
  found,
  total,
  goal,
  goalReached,
  paused,
}: HudProps) {
  const low = timeLeftMs > 0 && timeLeftMs < LOW_TIME_MS;
  const share = (value: number) => (total > 0 ? Math.min(100, (value / total) * 100) : 0);

  return (
    <header className={cx(styles.hud, styles[layout])}>
      <div className={styles.badges}>
        <Badge variant="level">{copy.hud.level(level)}</Badge>
        <Badge variant="region">{getRegionProfile(region).label}</Badge>
      </div>

      <div
        className={cx(styles.timer, low && styles.low, low && !paused && styles.pulse)}
        role="timer"
        aria-label={copy.hud.timeLeft}
        data-low={low}
      >
        {formatClock(timeLeftMs)}
      </div>

      <div className={styles.progress}>
        {goalReached && (
          <Badge variant="success" className={styles.goalBadge}>
            {copy.hud.goalReached}
          </Badge>
        )}
        <span className={styles.count}>{copy.hud.progress(found, total)}</span>
        <div
          className={cx(styles.bar, goalReached && styles.reached)}
          role="progressbar"
          aria-label={copy.hud.progressLabel(goal)}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={found}
        >
          <span className={styles.fill} style={{ inlineSize: `${share(found)}%` }} />
          <span className={styles.goal} style={{ insetInlineStart: `${share(goal)}%` }} />
        </div>
      </div>
    </header>
  );
}
