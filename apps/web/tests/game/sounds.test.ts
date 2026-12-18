import type { ServerMessage } from '@palabreo/shared';
import { describe, expect, it } from 'vitest';
import {
  countdownSecond,
  MASTER_VOLUME,
  SOUNDS,
  SoundPlayer,
  soundsFor,
  TICK_SECONDS,
} from '../../src/features/game/sounds';
import { FakeAudioContext } from './fake-audio';
import { juli, roundStarted, snapshot, T0, wordFound } from './messages';

const roundEnded = (result: 'passed' | 'failed'): ServerMessage => ({
  type: 'round.ended',
  level: 1,
  result,
  stars: result === 'passed' ? 2 : 0,
  found: 3,
  total: 5,
  missed: [],
  levelTop: [],
  nextRoundAt: result === 'passed' ? T0 + 8_000 : null,
  serverNow: T0,
});

describe('soundsFor', () => {
  it('maps live events to the sounds of §7.8', () => {
    expect(soundsFor(wordFound(0, 'mía'))).toEqual(['found']);
    expect(
      soundsFor({
        type: 'word.found',
        slotIndex: 2,
        word: 'camino',
        player: juli,
        points: 24,
        isFullWord: true,
      }),
    ).toEqual(['fullWord']);
    expect(soundsFor({ type: 'goal.reached', level: 1 })).toEqual(['goal']);
    expect(soundsFor(roundEnded('passed'))).toEqual(['levelPassed']);
    expect(soundsFor(roundEnded('failed'))).toEqual(['levelFailed']);
  });

  it('stays silent for snapshots and everything else, so a reconnection replays nothing', () => {
    expect(soundsFor(snapshot({ phase: 'playing' }))).toEqual([]);
    expect(soundsFor(roundStarted())).toEqual([]);
    expect(soundsFor({ type: 'pong', serverNow: T0 })).toEqual([]);
  });
});

describe('countdownSecond', () => {
  it('names the second to tick in the last ten, and nothing before or after', () => {
    expect(countdownSecond(TICK_SECONDS * 1000 + 1)).toBeNull();
    expect(countdownSecond(TICK_SECONDS * 1000)).toBe(10);
    expect(countdownSecond(9_001)).toBe(10);
    expect(countdownSecond(9_000)).toBe(9);
    expect(countdownSecond(1)).toBe(1);
    expect(countdownSecond(0)).toBeNull();
    expect(countdownSecond(-500)).toBeNull();
  });
});

describe('SoundPlayer', () => {
  it('schedules every note of a sound at a low volume', () => {
    const context = new FakeAudioContext();
    context.currentTime = 5;
    const player = new SoundPlayer(() => context as unknown as AudioContext);
    player.play('fullWord');
    expect(context.notes.map((note) => note.frequency)).toEqual(
      SOUNDS.fullWord.map((note) => note.frequency),
    );
    expect(context.notes[0]?.start).toBe(5);
    expect(context.notes.every((note) => note.stop > note.start)).toBe(true);
    expect(MASTER_VOLUME).toBeLessThanOrEqual(0.2);
  });

  it('drops sounds until a gesture unlocks the audio, then plays', () => {
    const context = new FakeAudioContext('suspended');
    const player = new SoundPlayer(() => context as unknown as AudioContext);
    player.play('found');
    expect(context.notes).toEqual([]);

    player.unlock();
    expect(context.resumed).toBe(1);
    player.play('found');
    expect(context.notes).toHaveLength(SOUNDS.found.length);
    // Nothing queued from before the unlock.
    player.unlock();
    expect(context.resumed).toBe(1);
  });

  it('does nothing where there is no Web Audio', () => {
    const player = new SoundPlayer(() => null);
    expect(() => {
      player.unlock();
      player.play('goal');
    }).not.toThrow();
  });
});
