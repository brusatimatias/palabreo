import type { ButtonHTMLAttributes } from 'react';
import { cx } from './cx';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Primary mustard, secondary navy outline, danger coral (§7.5). */
  variant?: ButtonVariant;
  /** `lg` for the dashboard's big game controls (§7.9). */
  size?: 'md' | 'lg';
};

export function Button({
  variant = 'primary',
  size = 'md',
  type = 'button',
  className,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(styles.button, styles[variant], styles[size], className)}
      data-variant={variant}
      {...rest}
    />
  );
}
