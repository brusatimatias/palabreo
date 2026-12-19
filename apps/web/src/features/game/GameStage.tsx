import { copy } from '../../copy';
import { Logo } from '../../design/Logo';
import { Panel } from '../../design/Panel';
import type { SocketStatus } from '../../realtime/socket';
import { Board } from './Board';
import { EndScreen } from './EndScreen';
import { FoundToast } from './FoundToast';
import type { GameViewState } from './state';
import { useSlotsLayout } from './slotsLayout';
import { useCountdownTick } from './useCountdownTick';
import { useNow } from './useNow';
import styles from './GameStage.module.css';

const noop = () => undefined;

export type GameStageProps = {
  game: GameViewState;
  socketStatus: SocketStatus;
  onToastDone: (id: number) => void;
  /** Once per second in the last ten of a running round: the countdown sound (§7.8). */
  onCountdownTick?: () => void;
};

/**
 * The game area of the page (§7.13), what the stream shows: the board with its HUD, letters,
 * slots and locks; under it the found toast or the level-end screen. It fills the space it is
 * given and never scrolls; sizes come from its container units (`--game-*` tokens).
 */
export function GameStage({ game, socketStatus, onToastDone, onCountdownTick }: GameStageProps) {
  const now = useNow();
  const layout = useSlotsLayout();
  // After `restarting` the round on screen is gone with the old server (§12): no board, no
  // countdown, until the new server's snapshot arrives.
  const restarting = game.chat === 'restarting';
  useCountdownTick(game, now, restarting ? noop : (onCountdownTick ?? noop));
  const round = game.phase === 'idle' ? null : game.round;
  const ended = game.phase === 'levelEnd' || game.phase === 'gameOver';
  const playing = game.synced && !restarting && (round !== null || ended);

  return (
    <section
      className={styles.stage}
      aria-label={copy.game.label}
      data-phase={game.phase}
      data-status={socketStatus}
      data-layout={layout}
    >
      {playing ? (
        <>
          <div className={styles.board}>
            {round && (
              <Board
                round={round}
                now={now}
                clockOffset={game.clockOffset}
                paused={game.phase === 'paused'}
                ended={ended}
                roundKey={game.roundKey}
              />
            )}
          </div>
          <div className={styles.below}>
            {ended ? (
              <EndScreen
                levelEnd={game.levelEnd}
                gameOver={game.phase === 'gameOver' ? game.gameOver : null}
                now={now}
                clockOffset={game.clockOffset}
              />
            ) : (
              <FoundToast toasts={game.toasts} onDone={onToastDone} />
            )}
          </div>
        </>
      ) : (
        <Panel className={styles.waiting}>
          <Logo size={64} />
          <p className={styles.waitingText}>
            {restarting
              ? copy.game.restarting
              : game.synced
                ? copy.game.waiting
                : copy.dashboard.connecting}
          </p>
        </Panel>
      )}

      {socketStatus === 'offline' && !restarting && (
        <p role="status" className={styles.offline}>
          {copy.dashboard.offline}
        </p>
      )}
    </section>
  );
}
