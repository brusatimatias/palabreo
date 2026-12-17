import { useEffect } from 'react';
import { useParams } from 'react-router';
import { copy } from '../copy';
import { Logo } from '../design/Logo';
import { Panel } from '../design/Panel';
import { Board } from '../features/overlay/Board';
import { useCanvasScale } from '../features/overlay/useCanvasScale';
import { useNow } from '../features/overlay/useNow';
import { useOverlay } from '../features/overlay/useOverlay';
import styles from './Overlay.module.css';

// OBS Browser Source: transparent page with a 1920×1080 design canvas,
// scaled to the source size (docs/SPEC.md §7.6).
export function Overlay() {
  const { token = '' } = useParams();
  const { state, status } = useOverlay(token);
  const scale = useCanvasScale();
  const now = useNow();

  useEffect(() => {
    document.body.classList.add(styles.transparentBody!);
    return () => document.body.classList.remove(styles.transparentBody!);
  }, []);

  const round = state.phase === 'idle' ? null : state.round;

  return (
    <div className={styles.viewport}>
      <div
        className={styles.canvas}
        style={{ transform: `scale(${scale})` }}
        data-phase={state.phase}
        data-status={status}
        data-layout={state.layout}
      >
        {status === 'rejected' ? (
          <Panel tone="overlay" className={styles.center}>
            <p className={styles.rejected}>{copy.overlay.rejected}</p>
          </Panel>
        ) : round ? (
          <Board round={round} layout={state.layout} now={now} clockOffset={state.clockOffset} />
        ) : (
          <Panel tone="overlay" className={styles.center}>
            <Logo size={64} />
            <p className={styles.waiting}>{copy.overlay.waiting}</p>
          </Panel>
        )}

        {status === 'offline' && <p className={styles.offline}>{copy.overlay.offline}</p>}
      </div>
    </div>
  );
}
