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
};

/** Top bar (§7.5): level, region, timer and progress towards the goal. */
export function Hud({ layout, level, region, timeLeftMs, found, total, goal }: HudProps) {
  const low = timeLeftMs > 0 && timeLeftMs < LOW_TIME_MS;
  const share = (value: number) => (total > 0 ? Math.min(100, (value / total) * 100) : 0);

  return (
    <header className={cx(styles.hud, styles[layout])}>
      <div className={styles.badges}>
        <Badge variant="level">{copy.hud.level(level)}</Badge>
        <Badge variant="region">{getRegionProfile(region).label}</Badge>
      </div>

      <div
        className={cx(styles.timer, low && styles.low)}
        role="timer"
        aria-label={copy.hud.timeLeft}
        data-low={low}
      >
        {formatClock(timeLeftMs)}
      </div>

      <div className={styles.progress}>
        <span className={styles.count}>{copy.hud.progress(found, total)}</span>
        <div
          className={styles.bar}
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
