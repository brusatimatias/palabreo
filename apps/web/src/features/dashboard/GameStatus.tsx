import type { ConnectionStatus, StreamerPlatform } from '@palabreo/shared';
import { copy } from '../../copy';
import { buttonClassName } from '../../design/Button';
import { cx } from '../../design/cx';
import { Panel } from '../../design/Panel';
import { PlatformLogo } from '../../design/PlatformLogo';
import { msUntil } from '../game/clock';
import { formatClock } from '../game/layout';
import type { ViewRound, GameViewState } from '../game/state';
import { useNow } from '../game/useNow';
import styles from './GameStatus.module.css';

const text = copy.dashboard.game;

/** Mustard dot when connected, coral on error, neutral otherwise (§7.9). */
function dotClass(chat: ConnectionStatus): string | undefined {
  if (chat === 'connected') return styles.connected;
  if (chat === 'error' || chat === 'authError') return styles.error;
  return undefined;
}

export type GameStatusProps = {
  game: GameViewState;
  /** The streamer's platform: where "Reconectar" logs in again after an `authError`. */
  platform: StreamerPlatform;
};

/** Chat connection status and where the game is: phase, level, progress and time left. */
export function GameStatus({ game, platform }: GameStatusProps) {
  const round = game.phase === 'idle' ? null : game.round;
  const found = round?.slots.filter((slot) => slot.found !== null).length ?? 0;

  return (
    <Panel className={styles.status}>
      <p className={styles.chat} role="status" data-status={game.chat}>
        <span className={cx(styles.dot, dotClass(game.chat))} aria-hidden="true" />
        {text.chat[game.chat]}
      </p>
      {game.chat === 'authError' && platform !== 'dev' && (
        // A full navigation: the server sends the browser on to the platform's login (§8).
        <a
          className={cx(buttonClassName('primary'), styles.reconnect)}
          href={`/auth/${platform}/login`}
        >
          <PlatformLogo platform={platform} />
          {text.reconnect(copy.dashboard.account.platform[platform])}
        </a>
      )}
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
function RoundClock({ round, clockOffset }: { round: ViewRound; clockOffset: number }) {
  const now = useNow(500);
  const left =
    round.endsAt !== null ? msUntil(round.endsAt, now, clockOffset) : (round.remainingMs ?? 0);
  return <>{formatClock(left)}</>;
}
