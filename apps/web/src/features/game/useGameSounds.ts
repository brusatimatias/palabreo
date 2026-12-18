import type { ServerMessage } from '@palabreo/shared';
import { useCallback, useEffect, useRef } from 'react';
import { type SoundName, SoundPlayer, soundsFor } from './sounds';

/**
 * The game page's sounds (§7.8, §7.13): `onMessage` plays the ones a live server message calls
 * for (snapshots never sound, so a reconnection doesn't replay anything) and `play` is there
 * for the countdown ticks, which the game area derives from its clock. Nothing plays while
 * `soundEnabled` is off.
 */
export function useGameSounds(soundEnabled: boolean) {
  const player = useRef<SoundPlayer | null>(null);
  const enabled = useRef(soundEnabled);
  useEffect(() => {
    enabled.current = soundEnabled;
  }, [soundEnabled]);

  const play = useCallback((name: SoundName) => {
    if (!enabled.current) return;
    player.current ??= new SoundPlayer();
    player.current.play(name);
  }, []);

  // Browsers only start audio after a gesture on the page: the first click or key unlocks it.
  useEffect(() => {
    const unlock = () => {
      player.current ??= new SoundPlayer();
      player.current.unlock();
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
    return () => {
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
  }, []);

  const onMessage = useCallback(
    (message: ServerMessage) => {
      // The snapshot carries the setting: take it at once, so an event of the same batch is
      // judged by the new value rather than wait for the next render.
      if (message.type === 'state.snapshot') enabled.current = message.soundEnabled;
      for (const name of soundsFor(message)) play(name);
    },
    [play],
  );

  return { onMessage, play };
}
