import { useEffect, useRef } from 'react';
import { msUntil } from './clock';
import { countdownSecond } from './sounds';
import type { GameViewState } from './state';

/**
 * Calls `onTick` once per second in the last ten of a running round (§7.8), from the game
 * area's clock (`now`). It follows the clock, not the events: after a reconnection or a resume
 * inside those seconds the countdown just carries on. Never while paused or once time is up.
 */
export function useCountdownTick(game: GameViewState, now: number, onTick: () => void): void {
  const round = game.phase === 'playing' ? game.round : null;
  const second =
    round?.endsAt != null ? countdownSecond(msUntil(round.endsAt, now, game.clockOffset)) : null;
  const tick = useRef(onTick);
  useEffect(() => {
    tick.current = onTick;
  }, [onTick]);
  useEffect(() => {
    if (second !== null) tick.current();
  }, [second]);
}
