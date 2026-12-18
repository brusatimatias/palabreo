import type { CSSProperties } from 'react';
import { cx } from './cx';
import { tilePoints } from './letters';
import styles from './Tile.module.css';

export type TileSize = 'l' | 'm' | 's';

export type TileProps = {
  /** One shown letter; it is uppercased here (seed letters never carry accents, §7.5). */
  letter: string;
  /** L up to 96 px round letters (fluid on the game page), M 56 px landing and screens, S 28 px inside answer slots. */
  size?: TileSize;
  /** Point value in the bottom-right corner; slots hide it, at 28 px it can't be read. */
  showPoints?: boolean;
  className?: string;
  /** For animation custom properties such as a stagger index (`--i`). */
  style?: CSSProperties;
};

/** Cream letter tile, the physical game piece of §7.5. */
export function Tile({ letter, size = 'm', showPoints = true, className, style }: TileProps) {
  const shown = letter.toLocaleUpperCase('es');
  const points = showPoints ? tilePoints(shown) : undefined;

  return (
    <span className={cx(styles.tile, styles[size], className)} style={style} data-size={size}>
      <span className={styles.letter}>{shown}</span>
      {points !== undefined && (
        <span className={styles.points} aria-hidden="true">
          {points}
        </span>
      )}
    </span>
  );
}
