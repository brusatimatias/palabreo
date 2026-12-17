import type { ComponentProps } from 'react';
import { cx } from './cx';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

export type ButtonProps = ComponentProps<'button'> & {
  /** Primary mustard, secondary navy outline, danger coral (§7.5). */
  variant?: ButtonVariant;
  /** `lg` for the dashboard's big game controls (§7.9). */
  size?: 'md' | 'lg';
};

/** The button look for an element that isn't a `<button>` (e.g. a link to the OAuth login). */
export function buttonClassName(
  variant: ButtonVariant = 'primary',
  size: 'md' | 'lg' = 'md',
): string {
  return cx(styles.button, styles[variant], styles[size]);
}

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
