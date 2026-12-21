import { copy } from '../../copy';
import { Panel } from '../../design/Panel';
import { LoginButtons } from './LoginButtons';
import styles from './PlayChoices.module.css';
import { RoomButtons } from './RoomButtons';
import { useWaking } from './useWaking';
import { WakingNotice } from './WakingNotice';

const text = copy.landing.ways;

/**
 * The hero's calls to action (§7.10): the two ways to play in two groups of the same size, side
 * by side (stacked on a phone), each with a line on who plays and how, and one waking notice for
 * both.
 */
export function PlayChoices() {
  const [waking, leave] = useWaking();
  return (
    <div className={styles.choices}>
      <div className={styles.groups}>
        <Panel
          className={styles.group}
          role="group"
          aria-labelledby="way-stream"
          aria-describedby="way-stream-note"
        >
          <div className={styles.heading}>
            <h2 id="way-stream" className={styles.title}>
              {text.stream}
            </h2>
            <p id="way-stream-note" className={styles.note}>
              {text.streamNote}
            </p>
          </div>
          <LoginButtons onLeave={leave} />
        </Panel>
        <Panel
          className={styles.group}
          role="group"
          aria-labelledby="way-friends"
          aria-describedby="way-friends-note"
        >
          <div className={styles.heading}>
            <h2 id="way-friends" className={styles.title}>
              {text.friends}
            </h2>
            <p id="way-friends-note" className={styles.note}>
              {text.friendsNote}
            </p>
          </div>
          <RoomButtons onLeave={leave} />
        </Panel>
      </div>
      <WakingNotice waking={waking} />
    </div>
  );
}
