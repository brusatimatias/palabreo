import { copy } from '../../copy';
import { Button } from '../../design/Button';
import styles from './AgainBar.module.css';

const text = copy.room.lobby;

export type AgainBarProps = {
  isHost: boolean;
  /** Host only (`game.restart`, from level 1); null while the socket isn't open. */
  onStart: (() => void) | null;
};

/**
 * After a game over (§13.6): the end screen stays on the board, and where the field was, the
 * host's "Otra partida" or, for guests, that the room waits for another game.
 */
export function AgainBar({ isHost, onStart }: AgainBarProps) {
  return (
    <div className={styles.bar}>
      <p className={styles.text}>{text.again}</p>
      {isHost && (
        <Button size="lg" disabled={!onStart} onClick={() => onStart?.()}>
          {text.startAgain}
        </Button>
      )}
    </div>
  );
}
