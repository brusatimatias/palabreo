import { useEffect } from 'react';
import { copy } from '../copy';
import styles from './Overlay.module.css';

// OBS Browser Source: transparent page with a 1920×1080 design canvas,
// scaled to the source size (docs/SPEC.md §7.6).
export function Overlay() {
  useEffect(() => {
    document.body.classList.add(styles.transparentBody!);
    return () => document.body.classList.remove(styles.transparentBody!);
  }, []);

  return (
    <div className={styles.canvas}>
      <p className={styles.waiting}>{copy.overlay.waiting}</p>
    </div>
  );
}
