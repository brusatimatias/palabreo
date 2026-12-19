import { PLAYER_NAME_LIMITS, playerNameSchema } from '@palabreo/shared';
import { type FormEvent, useId, useState } from 'react';
import { copy } from '../../copy';
import { Button } from '../../design/Button';
import styles from './PlayerNameForm.module.css';

const text = copy.room.name;

/** Room for a few stray spaces, which the name schema trims and collapses (§13.3). */
const MAX_TYPED = PLAYER_NAME_LIMITS.max + 8;

export type PlayerNameFormProps = {
  submitLabel: string;
  busyLabel: string;
  /** Creates or joins with a valid name; resolves with the error to show, or null. */
  onSubmit: (name: string) => Promise<string | null>;
};

/**
 * The name field and its button, to create a room or to join one (§13.2, §13.3). The name is
 * checked with the shared schema before it travels; the server's answers (taken name, full
 * room) come back as the message next to the field.
 */
export function PlayerNameForm({ submitLabel, busyLabel, onSubmit }: PlayerNameFormProps) {
  const id = useId();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = playerNameSchema.safeParse(name);
    if (!parsed.success) {
      setError(text.invalid);
      return;
    }
    setBusy(true);
    setError(null);
    const failure = await onSubmit(parsed.data);
    // On success the page moves on and this form goes away.
    if (failure) {
      setError(failure);
      setBusy(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={(event) => void handleSubmit(event)} noValidate>
      <label className={styles.label} htmlFor={id}>
        {text.label}
      </label>
      <input
        id={id}
        className={styles.input}
        value={name}
        maxLength={MAX_TYPED}
        placeholder={text.placeholder}
        autoComplete="nickname"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        aria-invalid={error !== null}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy || name.trim() === ''}>
        {busy ? busyLabel : submitLabel}
      </Button>
    </form>
  );
}
