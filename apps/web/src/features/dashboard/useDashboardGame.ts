import type { Command } from '@palabreo/shared';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { dashboardSocketUrl, GameSocket, type SocketStatus } from '../../realtime/socket';
import { dashboardReducer, initialDashboardState } from './state';

/** Live game state over `/ws/dashboard` (authorized by the session cookie), and commands. */
export function useDashboardGame() {
  const [state, dispatch] = useReducer(dashboardReducer, initialDashboardState);
  const [status, setStatus] = useState<SocketStatus>('connecting');
  const socketRef = useRef<GameSocket | null>(null);

  useEffect(() => {
    const socket = new GameSocket({
      url: dashboardSocketUrl(window.location),
      onMessage: (message, receivedAt) => dispatch({ type: 'message', message, receivedAt }),
      onStatus: setStatus,
    });
    socketRef.current = socket;
    socket.start();
    return () => {
      socket.stop();
      socketRef.current = null;
    };
  }, []);

  /** False when the socket isn't open: the controls are disabled then anyway. */
  const send = useCallback((command: Command) => socketRef.current?.send(command) ?? false, []);
  const dismissRejection = useCallback(() => dispatch({ type: 'rejection.dismissed' }), []);
  const dismissToast = useCallback((id: number) => dispatch({ type: 'toast.dismissed', id }), []);

  return { state, status, send, dismissRejection, dismissToast };
}
