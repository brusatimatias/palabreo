import { copy } from '../../copy';
import styles from './WakingNotice.module.css';

/** Always in the layout, empty until a button is used, so the page doesn't jump (§12). */
export function WakingNotice({ waking }: { waking: boolean }) {
  return (
    <p role="status" className={styles.notice}>
      {waking ? copy.landing.wakingServer : ''}
    </p>
  );
}
