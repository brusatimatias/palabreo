import type { ConnectionStatus } from '@palabreo/shared';
import { copy } from '../../copy';
import { cx } from '../../design/cx';
import { Panel } from '../../design/Panel';
import { msUntil } from '../overlay/clock';
import { formatClock } from '../overlay/layout';
import type { OverlayRound, OverlayState } from '../overlay/state';
import { useNow } from '../overlay/useNow';
import styles from './GameStatus.module.css';

const text = copy.dashboard.game;

/** Mustard dot when connected, coral on error, neutral otherwise (§7.9). */
function dotClass(chat: ConnectionStatus): string | undefined {
  if (chat === 'connected') return styles.connected;
  if (chat === 'error') return styles.error;
  return undefined;
}

export type GameStatusProps = { game: OverlayState };

/** Chat connection status and where the game is: phase, level, progress and time left. */
export function GameStatus({ game }: GameStatusProps) {
  const round = game.phase === 'idle' ? null : game.round;
  const found = round?.slots.filter((slot) => slot.found !== null).length ?? 0;

  return (
    <Panel className={styles.status}>
      <p className={styles.chat} role="status" data-status={game.chat}>
        <span className={cx(styles.dot, dotClass(game.chat))} aria-hidden="true" />
        {text.chat[game.chat]}
      </p>
      <ul className={styles.facts}>
        <li className={styles.phase}>{text.phase[game.phase]}</li>
        {round && <li>{text.level(round.level)}</li>}
        {round && <li>{text.progress(found, round.slots.length, round.goal)}</li>}
        {round && (game.phase === 'playing' || game.phase === 'paused') && (
          <li className={styles.clock}>
            <RoundClock round={round} clockOffset={game.clockOffset} />
          </li>
        )}
      </ul>
      {game.phase === 'gameOver' && game.gameOver?.reason === 'noBoards' && (
        <p className={styles.note}>{text.noBoards}</p>
      )}
    </Panel>
  );
}

/** Time left, ticking locally from the server deadline (paused: the frozen remainder). */
function RoundClock({ round, clockOffset }: { round: OverlayRound; clockOffset: number }) {
  const now = useNow(500);
  const left =
    round.endsAt !== null ? msUntil(round.endsAt, now, clockOffset) : (round.remainingMs ?? 0);
  return <>{formatClock(left)}</>;
}
