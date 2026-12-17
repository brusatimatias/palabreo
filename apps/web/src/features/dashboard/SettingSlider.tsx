import { useId } from 'react';
import styles from './SettingSlider.module.css';

export type SettingSliderProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** The value as read on screen ("2:00 min", "60 %"). */
  format: (value: number) => string;
  help?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
};

/** A labelled range input that shows its value and an optional help line. */
export function SettingSlider({
  label,
  value,
  min,
  max,
  step,
  format,
  help,
  disabled = false,
  onChange,
}: SettingSliderProps) {
  const id = useId();
  const shown = format(value);
  return (
    <div className={styles.slider} data-disabled={disabled || undefined}>
      <div className={styles.header}>
        <label htmlFor={id} className={styles.label}>
          {label}
        </label>
        <output htmlFor={id} className={styles.value}>
          {shown}
        </output>
      </div>
      <input
        id={id}
        type="range"
        className={styles.input}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={shown}
        aria-describedby={help ? `${id}-help` : undefined}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {help && (
        <p id={`${id}-help`} className={styles.help}>
          {help}
        </p>
      )}
    </div>
  );
}
