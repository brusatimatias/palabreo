import { type ReactNode, useId } from 'react';
import { cx } from '../../design/cx';
import styles from './LandingSection.module.css';

export type LandingSectionProps = {
  title: string;
  /** A short line under the title. */
  lead?: string;
  children: ReactNode;
  className?: string;
};

/** One block of the landing below the hero: a centered column with its h2 (§7.10). */
export function LandingSection({ title, lead, children, className }: LandingSectionProps) {
  const titleId = useId();
  return (
    <section className={cx(styles.section, className)} aria-labelledby={titleId}>
      <div className={styles.inner}>
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        {lead && <p className={styles.lead}>{lead}</p>}
        {children}
      </div>
    </section>
  );
}
