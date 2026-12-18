import type { SlotState } from '@palabreo/shared';
import type { CSSProperties } from 'react';
import { copy } from '../../copy';
import { AnswerSlot } from '../../design/AnswerSlot';
import { cx } from '../../design/cx';
import { type BoardLayout, slotColumns, slotRows } from './layout';
import styles from './Slots.module.css';

export type SlotsProps = {
  slots: SlotState[];
  layout: BoardLayout;
  /** Slots found live in this round: only they animate. */
  liveFound: readonly number[];
};

/** Every answer of the board, sorted by length, in 2–4 columns that never scroll (§7.6). */
export function Slots({ slots, layout, liveFound }: SlotsProps) {
  const sorted = [...slots].sort((a, b) => a.index - b.index);
  const columns = slotColumns(sorted.length, layout);
  const rows = slotRows(sorted.length, columns);

  return (
    <div
      className={cx(styles.slots, styles[layout])}
      role="list"
      aria-label={copy.board.answers}
      style={{ '--rows': rows } as CSSProperties}
      data-columns={columns}
    >
      {sorted.map((slot) => (
        <div key={slot.index} role="listitem" className={styles.item}>
          {slot.found ? (
            <AnswerSlot
              length={slot.length}
              status="found"
              word={slot.found.word}
              player={slot.found.player.username}
              animate={liveFound.includes(slot.index)}
            />
          ) : slot.revealed ? (
            <AnswerSlot length={slot.length} status="revealed" word={slot.revealed} />
          ) : (
            <AnswerSlot length={slot.length} status="empty" />
          )}
        </div>
      ))}
    </div>
  );
}
