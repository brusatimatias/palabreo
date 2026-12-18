import type { CSSProperties } from 'react';
import { copy } from '../../copy';
import { cx } from '../../design/cx';
import styles from './Stars.module.css';

/** Three stars, the first `count` filled (§7.5 level-end screen). */
export function Stars({ count }: { count: number }) {
  return (
    <div className={styles.stars} role="img" aria-label={copy.levelEnd.stars(count)}>
      {[0, 1, 2].map((index) => (
        <svg
          key={index}
          viewBox="0 0 24 24"
          aria-hidden="true"
          className={cx(styles.star, index < count && styles.filled)}
          style={{ '--i': index } as CSSProperties}
          data-filled={index < count}
        >
          <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" />
        </svg>
      ))}
    </div>
  );
}
