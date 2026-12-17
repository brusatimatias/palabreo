import { isOverlayUrlRejected } from '@palabreo/shared';
import { useEffect, useReducer, useState } from 'react';
import { GameSocket, overlaySocketUrl, type SocketStatus } from '../../realtime/socket';
import { initialOverlayState, overlayReducer } from './state';

/** Live overlay state for a token: the socket feeds the reducer. */
export function useOverlay(token: string) {
  const [state, dispatch] = useReducer(overlayReducer, initialOverlayState);
  const [status, setStatus] = useState<SocketStatus>('connecting');

  useEffect(() => {
    const socket = new GameSocket({
      url: overlaySocketUrl(token, window.location),
      isFinalClose: isOverlayUrlRejected,
      onMessage: (message, receivedAt) => dispatch({ type: 'message', message, receivedAt }),
      onStatus: setStatus,
    });
    socket.start();
    return () => socket.stop();
  }, [token]);

  return { state, status, dispatch };
}
