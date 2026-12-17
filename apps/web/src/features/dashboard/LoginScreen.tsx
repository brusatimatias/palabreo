import { loginFailureSchema } from '@palabreo/shared';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { apiSend } from '../../api';
import { copy } from '../../copy';
import { Button, buttonClassName } from '../../design/Button';
import { Logo } from '../../design/Logo';
import { Panel } from '../../design/Panel';
import styles from './LoginScreen.module.css';

export type LoginScreenProps = {
  /** Called after a successful login, to read the new session. */
  onLoggedIn: () => Promise<void>;
};

/**
 * `/dashboard` without a session (§7.9): Twitch, Kick (disabled until step 11) and, in
 * development only, the dev login with its fake streamer (§3). A platform login that failed
 * comes back as `?login=<reason>`.
 */
export function LoginScreen({ onLoggedIn }: LoginScreenProps) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [searchParams] = useSearchParams();
  const platformFailure = loginFailureSchema.safeParse(searchParams.get('login'));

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
          {/* A plain navigation: the server sends the browser on to Twitch. */}
          <a className={buttonClassName('primary', 'lg')} href="/auth/twitch/login">
            {copy.dashboard.login.twitch}
          </a>
          {/* Step 11 turns this into a link to the Kick login. */}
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

        {platformFailure.success && !failed && (
          <p role="alert" className={styles.error}>
            {copy.dashboard.login.failure[platformFailure.data]}
          </p>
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
