import type { OverlayLayout } from '@palabreo/shared';
import { cx } from '../../design/cx';
import { Panel } from '../../design/Panel';
import { msUntil } from './clock';
import { Hud } from './Hud';
import { copy } from '../../copy';
import { Letters } from './Letters';
import { LocksBar } from './LocksBar';
import { Slots } from './Slots';
import type { OverlayRound } from './state';
import styles from './Board.module.css';

export type BoardProps = {
  round: OverlayRound;
  layout: OverlayLayout;
  /** Local time of the current clock tick, and the server clock offset. */
  now: number;
  clockOffset: number;
  /** Paused: the panel gets a navy veil with "Pausa" (§7.6). */
  paused: boolean;
  /** The round is over (level end or game over): the timer stays at 0:00. */
  ended: boolean;
  /** Changes per round shown, so the letters remount and enter again. */
  roundKey: number;
};

/** The game panel: HUD, letters, answer slots and locks (§7.6). */
export function Board({ round, layout, now, clockOffset, paused, ended, roundKey }: BoardProps) {
  const timeLeftMs = ended
    ? 0
    : round.endsAt !== null
      ? msUntil(round.endsAt, now, clockOffset)
      : (round.remainingMs ?? 0);
  const found = round.slots.filter((slot) => slot.found).length;

  return (
    <Panel tone="overlay" className={cx(styles.board, styles[layout])}>
      <Hud
        layout={layout}
        level={round.level}
        region={round.region}
        timeLeftMs={timeLeftMs}
        found={found}
        total={round.slots.length}
        goal={round.goal}
        goalReached={round.goalReached}
        paused={paused}
      />
      <Letters key={roundKey} tiles={round.tiles} layout={layout} />
      <Slots slots={round.slots} layout={layout} liveFound={round.liveFound} />
      <LocksBar locks={round.locks} now={now} clockOffset={clockOffset} />
      {paused && (
        <div className={styles.veil} role="status">
          <span className={styles.pausedLabel}>{copy.paused}</span>
        </div>
      )}
    </Panel>
  );
}
