import type { ReactNode } from 'react';
import styles from './Section.module.css';

export type SectionProps = {
  title: string;
  /** Shown beside the title (e.g. the settings' save status). */
  aside?: ReactNode;
  children?: ReactNode;
};

/** A block of the game page's side column: its title and content (§7.13). */
export function Section({ title, aside, children }: SectionProps) {
  return (
    <section className={styles.section} aria-label={title}>
      <header className={styles.header}>
        <h2 className={styles.title}>{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}
