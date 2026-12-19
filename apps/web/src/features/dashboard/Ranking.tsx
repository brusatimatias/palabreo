import type { RankingEntry } from '@palabreo/shared';
import { copy } from '../../copy';
import { Panel } from '../../design/Panel';
import { usePlayerName } from '../../design/playerName';
import styles from './Ranking.module.css';

const text = copy.dashboard.game.ranking;

export type RankingProps = { ranking: RankingEntry[] };

/** The game ranking, highest first (§2 "Puntaje"). */
export function Ranking({ ranking }: RankingProps) {
  const showName = usePlayerName();
  return (
    <Panel className={styles.panel}>
      <h2 className={styles.title}>{text.title}</h2>
      {ranking.length === 0 ? (
        <p className={styles.empty}>{text.empty}</p>
      ) : (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col" className={styles.position}>
                  #
                </th>
                <th scope="col">{text.player}</th>
                <th scope="col" className={styles.number}>
                  {text.words}
                </th>
                <th scope="col" className={styles.number}>
                  {text.points}
                </th>
              </tr>
            </thead>
            <tbody>
              {ranking.map((entry, index) => (
                <tr key={entry.player.userId}>
                  <td className={styles.position}>{index + 1}</td>
                  <td className={styles.player}>{showName(entry.player.username)}</td>
                  <td className={styles.number}>{entry.words}</td>
                  <td className={styles.number}>{entry.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
