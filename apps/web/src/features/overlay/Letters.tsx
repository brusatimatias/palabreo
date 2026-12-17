import type { OverlayLayout } from '@palabreo/shared';
import { copy } from '../../copy';
import { cx } from '../../design/cx';
import { Tile } from '../../design/Tile';
import styles from './Letters.module.css';

export type LettersProps = { letters: string[]; layout: OverlayLayout };

/** The round's seed letters as big tiles (§7.5): L in `full`, M in the 640 px column. */
export function Letters({ letters, layout }: LettersProps) {
  return (
    <div
      className={cx(styles.letters, styles[layout])}
      role="group"
      aria-label={copy.board.letters}
    >
      {letters.map((letter, index) => (
        <Tile key={index} letter={letter} size={layout === 'full' ? 'l' : 'm'} />
      ))}
    </div>
  );
}
