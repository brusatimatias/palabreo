import type { RankingEntry } from '@palabreo/shared';
import type { BoardLayout } from './layout';
import { copy } from '../../copy';
import { cx } from '../../design/cx';
import { truncateName } from '../../design/letters';
import { Panel } from '../../design/Panel';
import { msUntil } from './clock';
import type { OverlayGameOver, OverlayLevelEnd } from './state';
import { Stars } from './Stars';
import styles from './EndScreen.module.css';

/** Players listed on the end screens. */
const TOP_LISTED = 3;

export type EndScreenProps = {
  layout: BoardLayout;
  levelEnd: OverlayLevelEnd | null;
  gameOver: OverlayGameOver | null;
  now: number;
  clockOffset: number;
};

/**
 * Level end ("¡Nivel superado!", with the countdown to the next level) and game over ("Fin de
 * la partida"), §7.5. It sits beside the board, which keeps showing the revealed answers.
 */
export function EndScreen({ layout, levelEnd, gameOver, now, clockOffset }: EndScreenProps) {
  if (!levelEnd && !gameOver) return null;
  const over = gameOver !== null;
  const top: RankingEntry[] = (over ? gameOver.topPlayers : (levelEnd?.levelTop ?? [])).slice(
    0,
    TOP_LISTED,
  );
  const nextIn =
    !over && levelEnd?.nextRoundAt != null
      ? Math.ceil(msUntil(levelEnd.nextRoundAt, now, clockOffset) / 1000)
      : null;

  return (
    <Panel
      tone="solid"
      className={cx(styles.screen, styles[layout])}
      role="dialog"
      aria-labelledby="end-title"
      data-kind={over ? 'gameOver' : 'levelEnd'}
    >
      <div className={styles.headline}>
        <h2 id="end-title" className={cx(styles.title, over ? styles.failed : styles.passed)}>
          {over ? copy.gameOver.title : copy.levelEnd.passed}
        </h2>

        {levelEnd && <Stars count={levelEnd.stars} />}

        <p className={styles.summary}>
          {levelEnd && copy.levelEnd.words(levelEnd.found, levelEnd.total)}
          {over && levelEnd && ' · '}
          {over && copy.gameOver.reached(gameOver.level)}
        </p>
        {gameOver?.reason === 'noBoards' && <p className={styles.note}>{copy.gameOver.noBoards}</p>}
        {nextIn !== null && (
          <p className={styles.next}>
            {nextIn > 0 ? copy.levelEnd.next(nextIn) : copy.levelEnd.starting}
          </p>
        )}
      </div>

      {top.length > 0 && (
        <section className={styles.top}>
          <h3 className={styles.topTitle}>{over ? copy.gameOver.top : copy.levelEnd.top}</h3>
          <ol className={styles.ranking}>
            {top.map((entry) => (
              <li key={entry.player.userId} className={styles.entry}>
                <span className={styles.player}>{truncateName(entry.player.username)}</span>
                <span className={styles.points}>{copy.levelEnd.points(entry.points)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </Panel>
  );
}
