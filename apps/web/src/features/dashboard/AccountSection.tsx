import { useState } from 'react';
import { copy } from '../../copy';
import { Button } from '../../design/Button';
import { Panel } from '../../design/Panel';
import styles from './AccountSection.module.css';
import { useDashboard } from './context';
import { Section } from './Section';

/** "Cuenta" (§7.9): who is logged in, and "Cerrar sesión". */
export function AccountSection() {
  const { me, logOut } = useDashboard();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // A blocked or broken avatar falls back to the initial (§8: the CSP limits image hosts).
  const [avatarBroken, setAvatarBroken] = useState(false);
  const platform = copy.dashboard.account.platform[me.platform];

  async function handleLogOut() {
    setBusy(true);
    setFailed(false);
    try {
      // On success the dashboard unmounts and shows the login screen.
      await logOut();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <Section title={copy.dashboard.account.title}>
      <Panel className={styles.card}>
        {me.avatarUrl && !avatarBroken ? (
          <img
            className={styles.avatar}
            src={me.avatarUrl}
            alt=""
            width={64}
            height={64}
            onError={() => setAvatarBroken(true)}
          />
        ) : (
          <span className={styles.avatar} aria-hidden="true">
            {me.displayName.charAt(0).toLocaleUpperCase('es')}
          </span>
        )}
        <div className={styles.who}>
          <p className={styles.name}>{me.displayName}</p>
          <p className={styles.platform}>{copy.dashboard.account.connectedWith(platform)}</p>
        </div>
        <Button variant="secondary" disabled={busy} onClick={() => void handleLogOut()}>
          {copy.dashboard.account.logOut}
        </Button>
      </Panel>
      {failed && (
        <p role="alert" className={styles.error}>
          {copy.dashboard.account.logOutFailed}
        </p>
      )}
    </Section>
  );
}
