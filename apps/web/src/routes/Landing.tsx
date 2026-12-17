import { copy } from '../copy';
import styles from './Landing.module.css';

export function Landing() {
  return (
    <main className={styles.hero}>
      <h1 className={styles.title}>{copy.landing.title}</h1>
      <p className={styles.subtitle}>{copy.landing.subtitle}</p>
    </main>
  );
}
