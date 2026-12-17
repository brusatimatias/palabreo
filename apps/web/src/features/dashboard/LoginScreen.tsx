import { useState } from 'react';
import { apiSend } from '../../api';
import { copy } from '../../copy';
import { Button } from '../../design/Button';
import { Logo } from '../../design/Logo';
import { Panel } from '../../design/Panel';
import styles from './LoginScreen.module.css';

export type LoginScreenProps = {
  /** Called after a successful login, to read the new session. */
  onLoggedIn: () => Promise<void>;
};

/**
 * `/dashboard` without a session (§7.9): Twitch and Kick (disabled until each integration
 * exists) and, in development only, the dev login with its fake streamer (§3).
 */
export function LoginScreen({ onLoggedIn }: LoginScreenProps) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function devLogIn() {
    setBusy(true);
    setFailed(false);
    try {
      await apiSend('/auth/dev/login', { method: 'POST' });
      await onLoggedIn();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <main className={styles.screen}>
      <Panel className={styles.card}>
        <Logo size={44} />
        <h1 className={styles.title}>{copy.dashboard.login.title}</h1>
        <p className={styles.subtitle}>{copy.dashboard.login.subtitle}</p>

        <div className={styles.actions}>
          {/* Steps 10 and 11 turn these into links to the OAuth login. */}
          <Button size="lg" disabled aria-describedby="login-soon">
            {copy.dashboard.login.twitch}
          </Button>
          <Button size="lg" disabled aria-describedby="login-soon">
            {copy.dashboard.login.kick}
          </Button>
          <p id="login-soon" className={styles.hint}>
            {copy.dashboard.login.soon}
          </p>
        </div>

        {import.meta.env.DEV && (
          <div className={styles.dev}>
            <Button variant="secondary" disabled={busy} onClick={() => void devLogIn()}>
              {copy.dashboard.login.dev}
            </Button>
            <p className={styles.hint}>{copy.dashboard.login.devHint}</p>
          </div>
        )}

        {failed && (
          <p role="alert" className={styles.error}>
            {copy.dashboard.login.failed}
          </p>
        )}
      </Panel>
    </main>
  );
}
