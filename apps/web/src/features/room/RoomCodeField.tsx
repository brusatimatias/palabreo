import { parseRoomCode } from '@palabreo/shared';
import { type FormEvent, useId, useState } from 'react';
import { copy } from '../../copy';
import { Button } from '../../design/Button';
import { cx } from '../../design/cx';
import styles from './RoomCodeField.module.css';
import { typedRoomCode } from './roomCode';

const text = copy.room.join;

export type RoomCodeFieldProps = {
  /** A well-formed code (normalized, without the dash): where to take the player next. */
  onCode: (code: string) => void;
  className?: string;
};

/**
 * Join by code (§13.2): any case, dashes or spaces, Crockford's look-alikes, or the whole
 * invite link. A malformed code is reported next to the field without leaving the page; whether
 * the room exists is for the room page to say. Shared by `/sala/nueva` and the landing.
 */
export function RoomCodeField({ onCode, className }: RoomCodeFieldProps) {
  const id = useId();
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = parseRoomCode(value);
    if (!code) {
      setInvalid(true);
      return;
    }
    onCode(code);
  }

  return (
    <form className={cx(styles.form, className)} onSubmit={handleSubmit} noValidate>
      <label className={styles.label} htmlFor={id}>
        {text.label}
      </label>
      <div className={styles.row}>
        <input
          id={id}
          className={styles.input}
          value={value}
          placeholder={text.placeholder}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="go"
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : undefined}
          onChange={(event) => {
            setValue(typedRoomCode(event.target.value));
            setInvalid(false);
          }}
        />
        <Button type="submit" variant="secondary" disabled={value.trim() === ''}>
          {text.submit}
        </Button>
      </div>
      {invalid && (
        <p id={`${id}-error`} role="alert" className={styles.error}>
          {text.invalid}
        </p>
      )}
    </form>
  );
}
