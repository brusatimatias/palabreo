import type { ReactNode } from 'react';
import styles from './Section.module.css';

export type SectionProps = {
  title: string;
  /** Shown beside the title (e.g. the settings' save status). */
  aside?: ReactNode;
  children?: ReactNode;
};

/** A dashboard section: its title and content. */
export function Section({ title, aside, children }: SectionProps) {
  return (
    <section className={styles.section} aria-label={title}>
      <header className={styles.header}>
        <h1 className={styles.title}>{title}</h1>
        {aside}
      </header>
      {children}
    </section>
  );
}
