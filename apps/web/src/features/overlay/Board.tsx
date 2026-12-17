import type { OverlayLayout } from '@palabreo/shared';
import { cx } from '../../design/cx';
import { Panel } from '../../design/Panel';
import { msUntil } from './clock';
import { Hud } from './Hud';
import { Letters } from './Letters';
import { Slots } from './Slots';
import type { OverlayRound } from './state';
import styles from './Board.module.css';

export type BoardProps = {
  round: OverlayRound;
  layout: OverlayLayout;
  /** Local time of the current clock tick, and the server clock offset. */
  now: number;
  clockOffset: number;
};

/** The game panel: HUD, letters and answer slots (§7.6). */
export function Board({ round, layout, now, clockOffset }: BoardProps) {
  const timeLeftMs =
    round.endsAt !== null ? msUntil(round.endsAt, now, clockOffset) : (round.remainingMs ?? 0);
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
      />
      <Letters letters={round.letters} layout={layout} />
      <Slots slots={round.slots} layout={layout} />
    </Panel>
  );
}
