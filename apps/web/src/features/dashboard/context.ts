import type { Command, MeResponse } from '@palabreo/shared';
import { useOutletContext } from 'react-router';
import type { SocketStatus } from '../../realtime/socket';
import type { DashboardState } from './state';

/** What the dashboard shell hands to every section (§7.9). */
export type DashboardContext = {
  me: MeResponse;
  updateMe: (patch: Partial<MeResponse>) => void;
  logOut: () => Promise<void>;
  /** After a 401 anywhere: reads the session again, and a gone session shows the login. */
  checkSession: () => void;
  game: DashboardState;
  socketStatus: SocketStatus;
  send: (command: Command) => boolean;
  dismissRejection: () => void;
};

export function useDashboard(): DashboardContext {
  return useOutletContext<DashboardContext>();
}
