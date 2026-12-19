import type { RoomPlayerState } from '@palabreo/shared';
import { useState } from 'react';
import { copy } from '../../copy';
import { Button } from '../../design/Button';
import { Panel } from '../../design/Panel';
import styles from './PlayersPanel.module.css';

const text = copy.room.players;

export type PlayersPanelProps = {
  players: RoomPlayerState[];
  meId: string;
  /** The host's kick (§13.3), after a confirmation; absent for guests. */
  onKick?: (playerId: string) => void;
};

/** The room's players (§13.6): name, connected dot, the host's badge and the host's kick. */
export function PlayersPanel({ players, meId, onKick }: PlayersPanelProps) {
  const [confirming, setConfirming] = useState<string | null>(null);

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
            {player.isHost ? (
              <span className={styles.host}>{text.host}</span>
            ) : (
              onKick &&
              (confirming === player.id ? (
                <span
                  className={styles.confirm}
                  role="group"
                  aria-label={text.kickAsk(player.name)}
                >
                  <span className={styles.ask}>{text.kickAsk(player.name)}</span>
                  <Button
                    variant="danger"
                    onClick={() => {
                      setConfirming(null);
                      onKick(player.id);
                    }}
                  >
                    {text.kickYes}
                  </Button>
                  <Button variant="secondary" onClick={() => setConfirming(null)}>
                    {text.kickNo}
                  </Button>
                </span>
              ) : (
                <Button
                  variant="secondary"
                  className={styles.kick}
                  aria-label={text.kickLabel(player.name)}
                  onClick={() => setConfirming(player.id)}
                >
                  {text.kick}
                </Button>
              ))
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
