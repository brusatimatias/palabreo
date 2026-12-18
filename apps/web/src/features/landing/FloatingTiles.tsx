import type { CSSProperties } from 'react';
import { Tile } from '../../design/Tile';
import { cx } from '../../design/cx';
import styles from './FloatingTiles.module.css';

type FloatingTile = {
  letter: string;
  /** Position in % of the hero, kept near the edges so they never sit under the text. */
  x: number;
  y: number;
  /** Resting tilt in degrees. */
  tilt: number;
  /** Seconds of one float; different ones keep the tiles out of step. */
  duration: number;
  /** Only from tablet up: a phone has room for the corner ones. */
  wide?: boolean;
};

const TILES: FloatingTile[] = [
  { letter: 'c', x: 6, y: 12, tilt: -8, duration: 7 },
  { letter: 'ñ', x: 88, y: 9, tilt: 6, duration: 8.5 },
  { letter: 'a', x: 14, y: 46, tilt: 5, duration: 9, wide: true },
  { letter: 's', x: 80, y: 40, tilt: -6, duration: 7.5, wide: true },
  { letter: 'm', x: 5, y: 80, tilt: 9, duration: 8 },
  { letter: 'o', x: 90, y: 78, tilt: -10, duration: 9.5 },
  { letter: 'r', x: 24, y: 18, tilt: 12, duration: 10, wide: true },
  { letter: 'e', x: 72, y: 86, tilt: 4, duration: 8.8, wide: true },
];

/** Cream tiles drifting over the hero's navy background (§7.10); decoration only. */
export function FloatingTiles() {
  return (
    <div className={styles.tiles} aria-hidden="true">
      {TILES.map(({ letter, x, y, tilt, duration, wide }, index) => (
        <span
          key={index}
          className={cx(styles.spot, wide && styles.wide)}
          style={
            {
              '--x': `${x}%`,
              '--y': `${y}%`,
              '--tilt': `${tilt}deg`,
              '--duration': `${duration}s`,
              '--i': index,
            } as CSSProperties
          }
        >
          <Tile letter={letter} size="m" />
        </span>
      ))}
    </div>
  );
}
