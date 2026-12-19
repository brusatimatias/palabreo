import type { MeResponse } from '@palabreo/shared';
import { useCallback, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router';
import { apiSend, isUnauthorized } from '../api';
import { copy } from '../copy';
import { Button } from '../design/Button';
import { Logo } from '../design/Logo';
import { AccountBar } from '../features/dashboard/AccountBar';
import { ChatSimulator } from '../features/dashboard/ChatSimulator';
import { type DashboardContext, DashboardContextValue } from '../features/dashboard/context';
import { ControlsSection } from '../features/dashboard/ControlsSection';
import { LoginScreen } from '../features/dashboard/LoginScreen';
import { Ranking } from '../features/dashboard/Ranking';
import { SettingsSection } from '../features/dashboard/SettingsSection';
import { StreamHelp } from '../features/dashboard/StreamHelp';
import { GameStage } from '../features/game/GameStage';
import { useDashboardGame } from '../features/dashboard/useDashboardGame';
import { useSession } from '../features/dashboard/useSession';
import styles from './Dashboard.module.css';

/**
 * `/dashboard`, the game page (§7.13): the login screen without a session; with one, the game
 * in the main area and its controls, settings, results and help beside it. The streamer
 * captures this window in OBS, so everything here is on stream: never secrets.
 */
export function Dashboard() {
  const { session, refresh } = useSession();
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
      return <DashboardShell me={session.me} refresh={reload} />;
  }
}

type DashboardShellProps = {
  me: MeResponse;
  refresh: () => Promise<void>;
};

function DashboardShell({ me, refresh }: DashboardShellProps) {
  const navigate = useNavigate();
  const { state, status, send, dismissRejection, dismissToast, playSound } = useDashboardGame();
  const tick = useCallback(() => playSound('tick'), [playSound]);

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
    // Back to the home page, where both ways to play start (§7.13).
    void navigate('/', { replace: true });
  }, [navigate]);

  const checkSession = useCallback(() => void refresh(), [refresh]);

  const context = useMemo<DashboardContext>(
    () => ({
      me,
      logOut,
      checkSession,
      game: state,
      socketStatus: status,
      send,
      dismissRejection,
      dismissToast,
    }),
    [me, logOut, checkSession, state, status, send, dismissRejection, dismissToast],
  );

  return (
    <DashboardContextValue.Provider value={context}>
      <div className={styles.page}>
        <header className={styles.header}>
          <h1 className={styles.brand}>
            <Logo size={28} />
          </h1>
          <AccountBar />
        </header>
        <main className={styles.game}>
          <GameStage
            game={state.game}
            socketStatus={status}
            onToastDone={dismissToast}
            onCountdownTick={tick}
          />
        </main>
        <aside className={styles.side}>
          <ControlsSection />
          <Ranking ranking={state.ranking} />
          <SettingsSection />
          <StreamHelp />
          {import.meta.env.DEV && <ChatSimulator />}
        </aside>
      </div>
    </DashboardContextValue.Provider>
  );
}
