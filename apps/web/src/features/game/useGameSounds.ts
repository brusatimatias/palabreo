import type { ServerMessage } from '@palabreo/shared';
import { useCallback, useEffect, useRef } from 'react';
import { msUntil } from './clock';
import { countdownSecond, SoundPlayer, soundsFor } from './sounds';
import type { GameViewState } from './state';
import { useNow } from './useNow';

/**
 * The game page's sounds (§7.8, §7.13): `onMessage` plays the ones a live server message calls
 * for, and the last seconds of a running round tick by themselves. Nothing plays while
 * `soundEnabled` is off. Snapshots never sound, so a reconnection doesn't replay anything.
 */
export function useGameSounds(game: GameViewState) {
  const player = useRef<SoundPlayer | null>(null);
  const enabled = useRef(game.soundEnabled);
  useEffect(() => {
    enabled.current = game.soundEnabled;
  }, [game.soundEnabled]);

  const play = useCallback((name: Parameters<SoundPlayer['play']>[0]) => {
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
      for (const name of soundsFor(message)) play(name);
    },
    [play],
  );

  // The countdown: one tick per second in the last ten, only while the round runs.
  const now = useNow(200);
  const round = game.phase === 'playing' ? game.round : null;
  const second =
    round?.endsAt != null ? countdownSecond(msUntil(round.endsAt, now, game.clockOffset)) : null;
  useEffect(() => {
    if (second !== null) play('tick');
  }, [second, play]);

  return { onMessage };
}
