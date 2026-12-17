import type { OverlayLayout } from '@palabreo/shared';
import { type CSSProperties, useLayoutEffect, useRef } from 'react';
import { copy } from '../../copy';
import { cx } from '../../design/cx';
import { Tile } from '../../design/Tile';
import { useReducedMotion } from '../../design/useReducedMotion';
import type { LetterTile } from './state';
import styles from './Letters.module.css';

/** Shuffle (§7.7): tiles swap places with FLIP over 400 ms. */
export const SHUFFLE_MS = 400;
/** With reduced motion every animation becomes a 150 ms fade (§7.7). */
export const REDUCED_FADE_MS = 150;

export type LettersProps = { tiles: LetterTile[]; layout: OverlayLayout };

/**
 * The round's seed letters as big tiles (§7.5): L in `full`, M in the 640 px column. They enter
 * one by one when the round starts (CSS) and slide to their new places on a shuffle (FLIP).
 * Remount it with a new key per round so the entrance plays again.
 */
export function Letters({ tiles, layout }: LettersProps) {
  const reducedMotion = useReducedMotion();
  const elements = useRef(new Map<number, HTMLElement>());
  const positions = useRef(new Map<number, number>());
  const order = tiles.map((tile) => tile.id).join(',');

  useLayoutEffect(() => {
    const previous = positions.current;
    const next = new Map<number, number>();
    // offsetLeft is in layout pixels, so the canvas scale doesn't skew the distances.
    for (const [id, element] of elements.current) next.set(id, element.offsetLeft);
    positions.current = next;
    if (previous.size === 0) return;

    for (const [id, element] of elements.current) {
      const from = previous.get(id);
      const to = next.get(id);
      if (from === undefined || to === undefined || from === to) continue;
      if (reducedMotion) {
        element.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: REDUCED_FADE_MS,
          easing: 'ease-out',
        });
      } else {
        element.animate(
          [{ transform: `translateX(${from - to}px)` }, { transform: 'translateX(0)' }],
          { duration: SHUFFLE_MS, easing: 'ease-in-out' },
        );
      }
    }
    // A layout change moves every tile: re-measure so the next shuffle starts from there.
  }, [order, reducedMotion, layout]);

  return (
    <div
      className={cx(styles.letters, styles[layout])}
      role="group"
      aria-label={copy.board.letters}
    >
      {tiles.map((tile, index) => (
        <span
          key={tile.id}
          className={styles.slot}
          // The entrance stagger follows the starting order (custom properties inherit).
          style={{ '--i': index } as CSSProperties}
          ref={(element) => {
            if (element) elements.current.set(tile.id, element);
            else elements.current.delete(tile.id);
          }}
        >
          <Tile letter={tile.letter} size={layout === 'full' ? 'l' : 'm'} className={styles.tile} />
        </span>
      ))}
    </div>
  );
}
