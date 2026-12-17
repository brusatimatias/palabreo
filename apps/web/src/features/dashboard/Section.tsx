import type { ReactNode } from 'react';
import styles from './Section.module.css';

export type SectionProps = { title: string; children?: ReactNode };

/** A dashboard section: its title and content. */
export function Section({ title, children }: SectionProps) {
  return (
    <section className={styles.section} aria-label={title}>
      <h1 className={styles.title}>{title}</h1>
      {children}
    </section>
  );
}
