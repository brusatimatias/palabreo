import { useCallback, useEffect } from 'react';
import { useParams } from 'react-router';
import { copy } from '../copy';
import { Logo } from '../design/Logo';
import { Panel } from '../design/Panel';
import { Board } from '../features/overlay/Board';
import { EndScreen } from '../features/overlay/EndScreen';
import { FoundToast } from '../features/overlay/FoundToast';
import { useCanvasScale } from '../features/overlay/useCanvasScale';
import { useNow } from '../features/overlay/useNow';
import { useOverlay } from '../features/overlay/useOverlay';
import styles from './Overlay.module.css';

// OBS Browser Source: transparent page with a 1920×1080 design canvas,
// scaled to the source size (docs/SPEC.md §7.6).
export function Overlay() {
  const { token = '' } = useParams();
  const { state, status, dispatch } = useOverlay(token);
  const scale = useCanvasScale();
  const now = useNow();

  useEffect(() => {
    document.body.classList.add(styles.transparentBody!);
    return () => document.body.classList.remove(styles.transparentBody!);
  }, []);

  const dismissToast = useCallback(
    (id: number) => dispatch({ type: 'toast.dismissed', id }),
    [dispatch],
  );

  const round = state.phase === 'idle' ? null : state.round;
  const ended = state.phase === 'levelEnd' || state.phase === 'gameOver';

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
        ) : round || ended ? (
          <>
            {round && (
              <Board
                round={round}
                layout={state.layout}
                now={now}
                clockOffset={state.clockOffset}
                paused={state.phase === 'paused'}
                ended={ended}
                roundKey={state.roundKey}
              />
            )}
            {ended && (
              <EndScreen
                layout={state.layout}
                levelEnd={state.levelEnd}
                gameOver={state.phase === 'gameOver' ? state.gameOver : null}
                now={now}
                clockOffset={state.clockOffset}
              />
            )}
            <FoundToast toasts={state.toasts} layout={state.layout} onDone={dismissToast} />
          </>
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
