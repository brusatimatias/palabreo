import { type FormEvent, useId, useState } from 'react';
import { ApiError, apiSend, isUnauthorized } from '../../api';
import { copy } from '../../copy';
import { Button } from '../../design/Button';
import { Panel } from '../../design/Panel';
import styles from './ChatSimulator.module.css';
import { useDashboard } from './context';

const text = copy.dashboard.game.simulator;

/** Fictitious chat users; several, to try locks and the ranking. */
export const SIMULATED_USERS = ['juli', 'pepe', 'caro', 'tomi'] as const;

/**
 * Development only (§3, §7.9): sends chat messages to the streamer's own channel through the
 * dev adapter, with the same validation and rate limits as a real chat.
 */
export function ChatSimulator() {
  const { checkSession } = useDashboard();
  const id = useId();
  const [username, setUsername] = useState<string>(SIMULATED_USERS[0]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = message.trim();
    if (!typed) return;
    setError(null);
    try {
      await apiSend('/api/dev/chat', { method: 'POST', body: { username, text: typed } });
      setMessage('');
    } catch (failure) {
      setError(
        failure instanceof ApiError && failure.code === 'CHAT_NOT_CONNECTED'
          ? text.notConnected
          : text.failed,
      );
      if (isUnauthorized(failure)) checkSession();
    }
  }

  return (
    <Panel className={styles.panel}>
      <div className={styles.header}>
        <h2 className={styles.title}>{text.title}</h2>
        <span className={styles.hint}>{text.hint}</span>
      </div>
      <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
        <label className={styles.field} htmlFor={`${id}-user`}>
          <span>{text.user}</span>
          <select
            id={`${id}-user`}
            className={styles.input}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          >
            {SIMULATED_USERS.map((name) => (
              <option key={name} value={name}>
                {copy.locks.name(name)}
              </option>
            ))}
          </select>
        </label>
        <label className={`${styles.field} ${styles.grow}`} htmlFor={`${id}-message`}>
          <span>{text.message}</span>
          <input
            id={`${id}-message`}
            className={styles.input}
            value={message}
            maxLength={500}
            autoComplete="off"
            placeholder={text.placeholder}
            onChange={(event) => setMessage(event.target.value)}
          />
        </label>
        <Button type="submit" disabled={message.trim() === ''}>
          {text.send}
        </Button>
      </form>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </Panel>
  );
}
