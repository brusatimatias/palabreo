import { useState } from 'react';
import { copy } from '../../copy';
import { Button } from '../../design/Button';
import styles from './AccountBar.module.css';
import { useDashboard } from './context';

/** Compact account block in the page header (§7.13): who is logged in, and "Cerrar sesión". */
export function AccountBar() {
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
      // On success the page unmounts: logging out goes back to the home page.
      await logOut();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <div className={styles.account} aria-label={copy.dashboard.account.title} role="group">
      {me.avatarUrl && !avatarBroken ? (
        <img
          className={styles.avatar}
          src={me.avatarUrl}
          alt=""
          width={40}
          height={40}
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
      {failed && (
        <p role="alert" className={styles.error}>
          {copy.dashboard.account.logOutFailed}
        </p>
      )}
    </div>
  );
}
