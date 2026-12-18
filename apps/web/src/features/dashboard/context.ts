import type { Command, MeResponse } from '@palabreo/shared';
import { createContext, useContext } from 'react';
import type { SocketStatus } from '../../realtime/socket';
import type { DashboardState } from './state';

/** What the game page hands to its blocks (§7.13): the session and the live game. */
export type DashboardContext = {
  me: MeResponse;
  logOut: () => Promise<void>;
  /** After a 401 anywhere: reads the session again, and a gone session shows the login. */
  checkSession: () => void;
  game: DashboardState;
  socketStatus: SocketStatus;
  send: (command: Command) => boolean;
  dismissRejection: () => void;
  dismissToast: (id: number) => void;
};

export const DashboardContextValue = createContext<DashboardContext | null>(null);

export function useDashboard(): DashboardContext {
  const context = useContext(DashboardContextValue);
  if (!context) throw new Error('useDashboard outside the game page');
  return context;
}
