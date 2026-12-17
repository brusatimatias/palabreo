import { describe, expect, it } from 'vitest';
import { copy } from '../../src/copy';
import { controlsFor } from '../../src/features/dashboard/controls';

const labels = copy.dashboard.game.controls;
const labelsFor = (...args: Parameters<typeof controlsFor>) =>
  controlsFor(...args).map((control) => control.label);

describe('controlsFor', () => {
  it('offers Iniciar with no game', () => {
    expect(controlsFor('idle', null)).toEqual([
      { command: { type: 'game.start', from: 'new' }, label: labels.start, variant: 'primary' },
    ]);
  });

  it('offers to continue a saved game or start over (§12)', () => {
    const controls = controlsFor('idle', { level: 3 });
    expect(controls.map((control) => control.command)).toEqual([
      { type: 'game.start', from: 'saved' },
      { type: 'game.start', from: 'new' },
    ]);
    expect(controls[0]?.label).toBe('Continuar desde el nivel 3');
  });

  it('pauses, shuffles, skips and stops a round in progress', () => {
    expect(labelsFor('playing', null)).toEqual([
      labels.pause,
      labels.shuffle,
      labels.skip,
      labels.stop,
    ]);
    expect(labelsFor('paused', null)).toEqual([
      labels.resume,
      labels.shuffle,
      labels.skip,
      labels.stop,
    ]);
  });

  it('only stops during the level-end screen (the next level starts by itself)', () => {
    expect(controlsFor('levelEnd', null).map((control) => control.command)).toEqual([
      { type: 'game.stop' },
    ]);
  });

  it('plays again from level 1 or stops after game over', () => {
    expect(controlsFor('gameOver', { level: 2 }).map((control) => control.command)).toEqual([
      { type: 'game.restart' },
      { type: 'game.stop' },
    ]);
  });

  it('marks stop as the danger action', () => {
    const stop = controlsFor('playing', null).find((control) => control.label === labels.stop);
    expect(stop?.variant).toBe('danger');
  });
});
