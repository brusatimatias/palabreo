import type { RoomPlayerState } from '@palabreo/shared';
import { copy } from '../../copy';
import { Panel } from '../../design/Panel';
import styles from './PlayersPanel.module.css';

const text = copy.room.players;

export type PlayersPanelProps = {
  players: RoomPlayerState[];
  meId: string;
};

/** The room's players (§13.6): name, connected dot and the host's badge. */
export function PlayersPanel({ players, meId }: PlayersPanelProps) {
  return (
    <Panel className={styles.panel}>
      <h2 className={styles.title}>
        {text.title} <span className={styles.count}>{players.length}</span>
      </h2>
      <ul className={styles.list}>
        {players.map((player) => (
          <li key={player.id} className={styles.player}>
            <span
              className={styles.dot}
              data-online={player.online}
              role="img"
              aria-label={player.online ? text.online : text.offline}
            />
            <span className={styles.name}>{player.name}</span>
            {player.id === meId && <span className={styles.you}>{text.you}</span>}
            {player.isHost && <span className={styles.host}>{text.host}</span>}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
