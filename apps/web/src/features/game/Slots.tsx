import type { SlotState } from '@palabreo/shared';
import type { CSSProperties } from 'react';
import { copy } from '../../copy';
import { AnswerSlot } from '../../design/AnswerSlot';
import { slotColumns, slotRows } from './layout';
import styles from './Slots.module.css';
import { useSlotsLayout } from './slotsLayout';

export type SlotsProps = {
  slots: SlotState[];
  /** Slots found live in this round: only they animate. */
  liveFound: readonly number[];
};

/**
 * Every answer of the board, sorted by length, in 2–4 columns that never scroll (§7.13); in a
 * room on a narrow screen, a list that scrolls rather than shrink the tiles under 16 px (§13.6).
 */
export function Slots({ slots, liveFound }: SlotsProps) {
  const layout = useSlotsLayout();
  const sorted = [...slots].sort((a, b) => a.index - b.index);
  const columns = slotColumns(sorted.length);
  const rows = slotRows(sorted.length, columns);
  const longest = Math.max(3, ...sorted.map((slot) => slot.length));

  return (
    <div
      className={styles.slots}
      role="list"
      aria-label={copy.board.answers}
      style={{ '--rows': rows, '--columns': columns, '--longest': longest } as CSSProperties}
      data-columns={columns}
      data-layout={layout}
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
