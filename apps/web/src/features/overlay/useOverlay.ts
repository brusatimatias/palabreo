import { useEffect, useReducer, useState } from 'react';
import { OverlaySocket, overlaySocketUrl, type SocketStatus } from './socket';
import { initialOverlayState, overlayReducer } from './state';

/** Live overlay state for a token: the socket feeds the reducer. */
export function useOverlay(token: string) {
  const [state, dispatch] = useReducer(overlayReducer, initialOverlayState);
  const [status, setStatus] = useState<SocketStatus>('connecting');

  useEffect(() => {
    const socket = new OverlaySocket({
      url: overlaySocketUrl(token, window.location),
      onMessage: (message, receivedAt) => dispatch({ type: 'message', message, receivedAt }),
      onStatus: setStatus,
    });
    socket.start();
    return () => socket.stop();
  }, [token]);

  return { state, status, dispatch };
}
