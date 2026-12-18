import { copy } from '../../copy';
import { Logo } from '../../design/Logo';
import { FloatingTiles } from './FloatingTiles';
import { LoginButtons } from './LoginButtons';
import styles from './Hero.module.css';

/** The landing's first screen (§7.10): logo, title, subtitle and the two login buttons. */
export function Hero() {
  return (
    <section className={styles.hero}>
      <FloatingTiles />
      <div className={styles.content}>
        <Logo size={40} className={styles.logo} />
        <h1 className={styles.title}>{copy.landing.title}</h1>
        <p className={styles.subtitle}>{copy.landing.subtitle}</p>
        <LoginButtons />
      </div>
    </section>
  );
}
