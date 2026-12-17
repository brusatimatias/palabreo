import type { MeResponse } from '@palabreo/shared';
import { useCallback, useEffect } from 'react';
import { Outlet } from 'react-router';
import { apiSend, isUnauthorized } from '../api';
import { copy } from '../copy';
import { Button } from '../design/Button';
import type { DashboardContext } from '../features/dashboard/context';
import { LoginScreen } from '../features/dashboard/LoginScreen';
import { Sidebar } from '../features/dashboard/Sidebar';
import { useDashboardGame } from '../features/dashboard/useDashboardGame';
import { useSession } from '../features/dashboard/useSession';
import styles from './Dashboard.module.css';

/**
 * `/dashboard` (§7.9): the login screen without a session; with one, the side bar and the
 * section of the URL, all sharing the session and the live game.
 */
export function Dashboard() {
  const { session, refresh, update, clear } = useSession();
  const reload = useCallback(() => refresh(), [refresh]);

  switch (session.status) {
    case 'loading':
      return (
        <main className={styles.center}>
          <p role="status">{copy.dashboard.connecting}</p>
        </main>
      );
    case 'unavailable':
      return (
        <main className={styles.center}>
          <p role="alert">{copy.dashboard.unavailable.text}</p>
          <Button variant="secondary" onClick={() => void reload()}>
            {copy.dashboard.unavailable.retry}
          </Button>
        </main>
      );
    case 'anonymous':
      return <LoginScreen onLoggedIn={reload} />;
    case 'ready':
      return <DashboardShell me={session.me} refresh={reload} update={update} clear={clear} />;
  }
}

type DashboardShellProps = {
  me: MeResponse;
  refresh: () => Promise<void>;
  update: (patch: Partial<MeResponse>) => void;
  clear: () => void;
};

function DashboardShell({ me, refresh, update, clear }: DashboardShellProps) {
  const { state, status, send, dismissRejection } = useDashboardGame();

  // A socket that keeps failing may mean the session expired: `/api/me` tells, and a 401 brings
  // back the login screen.
  useEffect(() => {
    if (status === 'offline') void refresh();
  }, [status, refresh]);

  const logOut = useCallback(async () => {
    try {
      await apiSend('/auth/logout', { method: 'POST' });
    } catch (error) {
      // Already logged out: nothing left to end.
      if (!isUnauthorized(error)) throw error;
    }
    clear();
  }, [clear]);

  const checkSession = useCallback(() => void refresh(), [refresh]);

  const context: DashboardContext = {
    me,
    updateMe: update,
    logOut,
    checkSession,
    game: state,
    socketStatus: status,
    send,
    dismissRejection,
  };

  return (
    <div className={styles.shell}>
      <Sidebar displayName={me.displayName} />
      <main className={styles.content}>
        {status === 'offline' && (
          <p role="status" className={styles.offline}>
            {copy.dashboard.offline}
          </p>
        )}
        <Outlet context={context} />
      </main>
    </div>
  );
}
