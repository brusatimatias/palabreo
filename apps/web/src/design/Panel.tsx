import type { HTMLAttributes } from 'react';
import { cx } from './cx';
import styles from './Panel.module.css';

export type PanelProps = HTMLAttributes<HTMLDivElement> & {
  /** `solid` navy-800 (dashboard, level end); `overlay` navy-900 at 92 % over the stream (§7.6). */
  tone?: 'solid' | 'overlay';
};

/** Rounded surface with the panel shadow (§7.4). */
export function Panel({ tone = 'solid', className, ...rest }: PanelProps) {
  return <div className={cx(styles.panel, styles[tone], className)} {...rest} />;
}
