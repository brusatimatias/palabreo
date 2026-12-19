import { GUESS_MAX_LENGTH } from '@palabreo/shared';
import { type FormEvent, useId, useRef, useState } from 'react';
import { copy } from '../../copy';
import { Button } from '../../design/Button';
import styles from './GuessBar.module.css';

const text = copy.room.guess;

export type GuessBarProps = {
  /** Why the field is off (no round running, paused, offline); null while a round runs. */
  disabledReason: string | null;
  /** Sends the word; false when it couldn't go (the socket isn't open). */
  onGuess: (text: string) => boolean;
};

/**
 * The field to send words (§13.5): Enter or "Mandar", emptied after sending and keeping the
 * focus to go on typing. No autocorrect nor capitals; there is no individual answer, the board
 * is the feedback.
 */
export function GuessBar({ disabledReason, onGuess }: GuessBarProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const disabled = disabledReason !== null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const word = value.trim();
    if (!word || disabled) return;
    if (onGuess(word)) setValue('');
    input.current?.focus();
  }

  return (
    <form className={styles.bar} onSubmit={handleSubmit}>
      <label className={styles.label} htmlFor={id}>
        {text.label}
      </label>
      <input
        ref={input}
        id={id}
        className={styles.input}
        value={value}
        maxLength={GUESS_MAX_LENGTH}
        placeholder={disabledReason ?? text.placeholder}
        disabled={disabled}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="send"
        // When the keyboard opens, keep the field in view once the page has its new height.
        onFocus={(event) => {
          const field = event.currentTarget;
          window.visualViewport?.addEventListener(
            'resize',
            () => field.scrollIntoView({ block: 'nearest' }),
            { once: true },
          );
        }}
        onChange={(event) => setValue(event.target.value)}
      />
      <Button type="submit" size="lg" disabled={disabled || value.trim() === ''}>
        {text.send}
      </Button>
    </form>
  );
}
