import type { CSSProperties } from 'react';
import { copy } from '../copy';
import { cx } from './cx';
import { tileLetters, truncateName } from './letters';
import { Tile } from './Tile';
import styles from './AnswerSlot.module.css';

export type AnswerSlotProps = { length: number; className?: string } & (
  | { status: 'empty' }
  /** `word` is the visible form, with accents; `player` the finder's display name. */
  | {
      status: 'found';
      word: string;
      player: string;
      /** Found just now: the tiles flip in and the slot flashes mustard (§7.7). */
      animate?: boolean;
    }
  /** An answer nobody found, shown when the round ends. */
  | { status: 'revealed'; word: string }
);

/** One answer of the board (§7.5): empty boxes, found tiles with the player, or revealed. */
export function AnswerSlot(props: AnswerSlotProps) {
  const { length, className } = props;

  if (props.status === 'empty') {
    return (
      <div
        role="group"
        aria-label={copy.slots.empty(length)}
        className={cx(styles.slot, className)}
        data-status="empty"
      >
        <span className={styles.boxes}>
          {Array.from({ length }, (_, index) => (
            <span key={index} className={styles.emptyBox} />
          ))}
        </span>
      </div>
    );
  }

  const letters = tileLetters(props.word);

  if (props.status === 'revealed') {
    return (
      <div
        role="group"
        aria-label={copy.slots.revealed(props.word)}
        className={cx(styles.slot, className)}
        data-status="revealed"
      >
        <span className={styles.boxes} aria-hidden="true">
          {letters.map((letter, index) => (
            <span key={index} className={styles.revealedBox}>
              {letter}
            </span>
          ))}
        </span>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={copy.slots.found(props.word, props.player)}
      className={cx(styles.slot, props.animate && styles.flash, className)}
      data-status="found"
      data-animate={props.animate ?? false}
    >
      <span className={styles.boxes} aria-hidden="true">
        {letters.map((letter, index) => (
          <Tile
            key={index}
            letter={letter}
            size="s"
            showPoints={false}
            className={props.animate ? styles.flip : undefined}
            style={props.animate ? ({ '--i': index } as CSSProperties) : undefined}
          />
        ))}
      </span>
      <span className={styles.player} aria-hidden="true">
        {truncateName(props.player)}
      </span>
    </div>
  );
}
