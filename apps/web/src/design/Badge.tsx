import type { ReactNode } from 'react';
import { cx } from './cx';
import styles from './Badge.module.css';

export type BadgeVariant = 'level' | 'region' | 'success' | 'alert';

export type BadgeProps = {
  /**
   * `level` mustard with navy text, `region` small navy-400 outline, `success` small mustard
   * ("¡Meta!"), `alert` coral (§7.5).
   */
  variant: BadgeVariant;
  children: ReactNode;
  className?: string;
};

export function Badge({ variant, children, className }: BadgeProps) {
  return (
    <span className={cx(styles.badge, styles[variant], className)} data-variant={variant}>
      {children}
    </span>
  );
}
