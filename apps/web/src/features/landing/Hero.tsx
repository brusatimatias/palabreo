import { copy } from '../../copy';
import { Logo } from '../../design/Logo';
import { FloatingTiles } from './FloatingTiles';
import { LoginButtons } from './LoginButtons';
import styles from './Hero.module.css';

/** The logo's tiles follow the screen width, so the wordmark fits a 320 px phone. */
const LOGO_TILE = 'clamp(26px, 8vw, 48px)';

/** The landing's first screen (§7.10): logo, title, subtitle and the two login buttons. */
export function Hero() {
  return (
    <section className={styles.hero}>
      <FloatingTiles />
      <div className={styles.content}>
        <Logo size={LOGO_TILE} className={styles.logo} />
        <h1 className={styles.title}>{copy.landing.title}</h1>
        <p className={styles.subtitle}>{copy.landing.subtitle}</p>
        <LoginButtons />
      </div>
    </section>
  );
}
