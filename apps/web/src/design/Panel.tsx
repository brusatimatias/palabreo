import type { HTMLAttributes } from 'react';
import { cx } from './cx';
import styles from './Panel.module.css';

export type PanelProps = HTMLAttributes<HTMLDivElement>;

/** Rounded navy-800 surface with the panel shadow (§7.4). */
export function Panel({ className, ...rest }: PanelProps) {
  return <div className={cx(styles.panel, className)} {...rest} />;
}
