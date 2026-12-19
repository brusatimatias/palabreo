import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSharedSoundPlayer, SOUNDS } from '../../src/features/game/sounds';
import { initialGameViewState, type GameViewState } from '../../src/features/game/state';
import { useCountdownTick } from '../../src/features/game/useCountdownTick';
import { useGameSounds } from '../../src/features/game/useGameSounds';
import { useNow } from '../../src/features/game/useNow';
import { FakeAudioContext } from './fake-audio';
import { snapshot, T0, wordFound } from './messages';

beforeEach(() => {
  resetSharedSoundPlayer();
  FakeAudioContext.instances = [];
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const notes = () => FakeAudioContext.instances.flatMap((context) => context.notes);

describe('useGameSounds', () => {
  it('plays the sound of a live message, never of a snapshot', () => {
    const { result } = renderHook(() => useGameSounds(true));
    act(() => result.current.onMessage(wordFound(0, 'mía')));
    expect(notes()).toHaveLength(SOUNDS.found.length);
    act(() => result.current.onMessage(snapshot()));
    expect(notes()).toHaveLength(SOUNDS.found.length);
  });

  it('stays silent with the sound turned off, and plays again once it is back on', () => {
    const { result, rerender } = renderHook((enabled: boolean) => useGameSounds(enabled), {
      initialProps: false,
    });
    act(() => result.current.onMessage(wordFound(0, 'mía')));
    act(() => result.current.play('tick'));
    expect(notes()).toEqual([]);

    rerender(true);
    act(() => result.current.onMessage(wordFound(1, 'can')));
    expect(notes()).toHaveLength(SOUNDS.found.length);
  });

  it('takes the setting from a snapshot at once, for events of the same batch', () => {
    const { result } = renderHook(() => useGameSounds(true));
    act(() => {
      result.current.onMessage(snapshot({ soundEnabled: false }));
      result.current.onMessage(wordFound(0, 'mía'));
    });
    expect(notes()).toEqual([]);
  });
});

const round = (endsAt: number | null, remainingMs: number | null = null) => ({
  level: 1,
  region: 'general' as const,
  tiles: [],
  liveFound: [],
  slots: [],
  goal: 1,
  goalReached: false,
  endsAt,
  remainingMs,
  locks: [],
});

/** The countdown as the game area runs it: its clock ticks every 250 ms. */
function countdown(game: GameViewState) {
  const onTick = vi.fn();
  renderHook(() => useCountdownTick(game, useNow(), onTick));
  return onTick;
}

/** One render per second, as in a browser (a single act would batch them into one). */
function seconds(count: number) {
  for (let i = 0; i < count; i++) {
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
  }
}

describe('useCountdownTick', () => {
  const playing = (endsAt: number): GameViewState => ({
    ...initialGameViewState,
    synced: true,
    phase: 'playing',
    round: round(endsAt),
  });

  it('ticks once per second in the last ten seconds, then stops at 0:00', () => {
    const onTick = countdown(playing(T0 + 12_500));
    seconds(2);
    expect(onTick).not.toHaveBeenCalled();
    seconds(1);
    expect(onTick).toHaveBeenCalledTimes(1);
    seconds(3);
    expect(onTick).toHaveBeenCalledTimes(4);
    seconds(12);
    expect(onTick).toHaveBeenCalledTimes(10);
  });

  it('carries on after a reconnection inside the last ten seconds, without catching up', () => {
    // A snapshot of a round with 5 s left: the countdown follows the clock from there.
    const onTick = countdown(playing(T0 + 5_000));
    expect(onTick).toHaveBeenCalledTimes(1);
    seconds(5);
    expect(onTick).toHaveBeenCalledTimes(5);
  });

  it('never ticks while paused or idle', () => {
    expect(
      countdown({ ...playing(T0), phase: 'paused', round: round(null, 5_000) }),
    ).not.toHaveBeenCalled();
    const idle = countdown({ ...playing(T0 + 5_000), phase: 'idle' });
    seconds(6);
    expect(idle).not.toHaveBeenCalled();
  });
});
