import { formatRoomCode, type RoomPlayerState } from '@palabreo/shared';
import { copy } from '../../copy';
import { Button } from '../../design/Button';
import { Panel } from '../../design/Panel';
import styles from './RoomLobby.module.css';

const text = copy.room.lobby;

export type RoomLobbyProps = {
  code: string;
  players: RoomPlayerState[];
  isHost: boolean;
  /** A game a restart interrupted, which the host can continue (§12). */
  resumable: { level: number } | null;
  /** Host only; null while the socket isn't open. */
  onStart: ((from: 'new' | 'saved') => void) | null;
};

/**
 * The waiting room, in the game area before a game (§13.6): who's in, the code big enough to
 * dictate, and the host's Iniciar right there.
 */
export function RoomLobby({ code, players, isHost, resumable, onStart }: RoomLobbyProps) {
  return (
    <Panel className={styles.lobby}>
      <h2 className={styles.title}>{text.title}</h2>
      <div className={styles.code}>
        <span className={styles.dictate}>{text.dictate}</span>
        <span className={styles.codeValue}>{formatRoomCode(code)}</span>
      </div>
      <ul className={styles.players} aria-label={copy.room.players.title}>
        {players.map((player) => (
          <li key={player.id} className={styles.player} data-online={player.online}>
            {player.name}
          </li>
        ))}
      </ul>
      {isHost ? (
        <div className={styles.host}>
          <p className={styles.hint}>{text.hostHint}</p>
          <div className={styles.buttons}>
            <Button size="lg" disabled={!onStart} onClick={() => onStart?.('new')}>
              {text.start}
            </Button>
            {resumable && (
              <Button
                size="lg"
                variant="secondary"
                disabled={!onStart}
                onClick={() => onStart?.('saved')}
              >
                {text.resume(resumable.level)}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <p className={styles.hint}>{text.guestHint}</p>
      )}
    </Panel>
  );
}
