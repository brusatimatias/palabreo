import {
  ROOM_KICKED_CLOSE,
  ROOM_REPLACED_CLOSE,
  type RoomClientMessage,
  type RoomServerMessage,
  roomServerMessageSchema,
} from '@palabreo/shared';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { GameSocket, roomSocketUrl, type SocketStatus } from '../../realtime/socket';
import { useGameSounds } from '../game/useGameSounds';
import { initialRoomState, roomReducer } from './state';
import { useSoundPreference } from './useSoundPreference';

/** Why the room page left the room for good: kicked, or the same player opened it elsewhere. */
export type RoomExit = 'kicked' | 'replaced';

/**
 * Live room state over `/ws/room/:code` (authorized by the player's room cookie): the game,
 * the players and this device's sound. Neither a kick nor a newer tab reconnects (§13.6).
 */
export function useRoomGame(code: string) {
  const [state, dispatch] = useReducer(roomReducer, initialRoomState);
  const [status, setStatus] = useState<SocketStatus>('connecting');
  const [exit, setExit] = useState<RoomExit | null>(null);
  const [soundOn, setSoundOn] = useSoundPreference();
  const socketRef = useRef<GameSocket<RoomServerMessage, RoomClientMessage> | null>(null);
  const { onMessage: playSounds, play: playSound } = useGameSounds(soundOn);
  // The socket is created once; it reads the latest handler and preference through refs.
  const soundsRef = useRef(playSounds);
  const soundOnRef = useRef(soundOn);
  useEffect(() => {
    soundsRef.current = playSounds;
    soundOnRef.current = soundOn;
  }, [playSounds, soundOn]);

  // `attempt` restarts the socket: "Jugar acá" after the room was opened in another tab.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const socket = new GameSocket<RoomServerMessage, RoomClientMessage>({
      url: roomSocketUrl(code, window.location),
      schema: roomServerMessageSchema,
      onMessage: (message, receivedAt) => {
        if (message.type === 'room.closed') setExit('kicked');
        dispatch({ type: 'message', message, receivedAt, soundEnabled: soundOnRef.current });
        // The game's sounds; snapshots never sound, and the room's own messages have none.
        if (
          message.type !== 'state.snapshot' &&
          message.type !== 'room.players' &&
          message.type !== 'room.closed'
        ) {
          soundsRef.current(message);
        }
      },
      onStatus: setStatus,
      finalCloseCodes: [ROOM_KICKED_CLOSE, ROOM_REPLACED_CLOSE],
      onFinalClose: (closeCode) =>
        setExit(closeCode === ROOM_REPLACED_CLOSE ? 'replaced' : 'kicked'),
    });
    socketRef.current = socket;
    socket.start();
    return () => {
      socket.stop();
      socketRef.current = null;
    };
  }, [code, attempt]);

  /** False when the socket isn't open: the controls are disabled then anyway. */
  const send = useCallback(
    (message: RoomClientMessage) => socketRef.current?.send(message) ?? false,
    [],
  );
  const reconnect = useCallback(() => {
    setExit(null);
    setAttempt((value) => value + 1);
  }, []);
  const dismissRejection = useCallback(() => dispatch({ type: 'rejection.dismissed' }), []);
  const dismissToast = useCallback((id: number) => dispatch({ type: 'toast.dismissed', id }), []);

  return {
    state,
    status,
    exit,
    soundOn,
    setSoundOn,
    send,
    reconnect,
    dismissRejection,
    dismissToast,
    playSound,
  };
}
