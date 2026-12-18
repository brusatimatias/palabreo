import type { CSSProperties } from 'react';
import { copy } from '../copy';
import { cx } from './cx';
import styles from './Logo.module.css';

export type LogoVariant = 'full' | 'icon' | 'mono';

export type LogoProps = {
  /** `full` wordmark on cream tiles, `icon` one tile with the "P", `mono` cream outline (§7.11). */
  variant?: LogoVariant;
  /**
   * Tile size: px, or any CSS length (e.g. a `clamp()` that follows the viewport); letters and
   * spacing scale with it.
   */
  size?: number | string;
  className?: string;
};

/** "PALABREO" with every letter on a tile; the final "O" sits slightly rotated (§7.11). */
export function Logo({ variant = 'full', size = 40, className }: LogoProps) {
  const word = copy.brand.toLocaleUpperCase('es');
  const letters = variant === 'icon' ? [word[0] ?? ''] : Array.from(word);

  return (
    <span
      role="img"
      aria-label={copy.brand}
      className={cx(styles.logo, variant === 'mono' && styles.mono, className)}
      style={{ '--logo-tile': typeof size === 'number' ? `${size}px` : size } as CSSProperties}
      data-variant={variant}
    >
      {letters.map((letter, index) => (
        <span
          key={index}
          aria-hidden="true"
          className={cx(
            styles.tile,
            variant !== 'icon' && index === letters.length - 1 && styles.settling,
          )}
        >
          {letter}
        </span>
      ))}
    </span>
  );
}
