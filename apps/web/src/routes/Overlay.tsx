import { useEffect } from 'react';
import { useParams } from 'react-router';
import { copy } from '../copy';
import { useOverlay } from '../features/overlay/useOverlay';
import styles from './Overlay.module.css';

// OBS Browser Source: transparent page with a 1920×1080 design canvas,
// scaled to the source size (docs/SPEC.md §7.6).
export function Overlay() {
  const { token = '' } = useParams();
  const { state, status } = useOverlay(token);

  useEffect(() => {
    document.body.classList.add(styles.transparentBody!);
    return () => document.body.classList.remove(styles.transparentBody!);
  }, []);

  return (
    <div className={styles.canvas} data-phase={state.phase} data-status={status}>
      {status === 'rejected' ? (
        <p className={styles.waiting}>{copy.overlay.rejected}</p>
      ) : (
        <p className={styles.waiting}>{copy.overlay.waiting}</p>
      )}
      {status === 'offline' && <p>{copy.overlay.offline}</p>}
    </div>
  );
}
