import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@palabreo/shared';
import {
  type DashboardState,
  dashboardReducer,
  initialDashboardState,
} from '../../src/features/dashboard/state';
import { juli, pepe, roundStarted, snapshot, T0, wordFound } from '../overlay/messages';

function apply(messages: ServerMessage[], state = initialDashboardState): DashboardState {
  return messages.reduce(
    (current, message) => dashboardReducer(current, { type: 'message', message, receivedAt: T0 }),
    state,
  );
}

describe('dashboardReducer', () => {
  it('keeps the game state of the overlay reducer', () => {
    const state = apply([snapshot({ connection: 'error' }), roundStarted()]);
    expect(state.game.synced).toBe(true);
    expect(state.game.chat).toBe('error');
    expect(state.game.phase).toBe('playing');
    expect(state.game.round?.level).toBe(1);
  });

  it('takes the ranking and the saved game from the snapshot', () => {
    const ranking = [{ player: pepe, points: 9, words: 2 }];
    const state = apply([snapshot({ ranking, resumable: { level: 4 } })]);
    expect(state.ranking).toEqual(ranking);
    expect(state.resumable).toEqual({ level: 4 });
  });

  it('adds every found word to the ranking with the engine rule', () => {
    const state = apply([
      snapshot({ ranking: [{ player: pepe, points: 9, words: 2 }] }),
      roundStarted(),
      wordFound(0, 'cam', juli),
      wordFound(1, 'mina', juli),
    ]);
    expect(state.ranking).toEqual([
      { player: juli, points: 10, words: 2 },
      { player: pepe, points: 9, words: 2 },
    ]);
  });

  it('replaces the ranking on a new snapshot (a restart from level 1 empties it)', () => {
    const state = apply([snapshot(), roundStarted(), wordFound(0, 'cam'), snapshot()]);
    expect(state.ranking).toEqual([]);
  });

  it('keeps the last rejected command until dismissed, with a new id each time', () => {
    const rejected: ServerMessage = {
      type: 'command.rejected',
      command: 'game.start',
      reason: 'noSavedGame',
    };
    const once = apply([snapshot(), rejected]);
    expect(once.rejection).toEqual({ id: 1, command: 'game.start', reason: 'noSavedGame' });
    expect(apply([rejected], once).rejection?.id).toBe(2);
    expect(dashboardReducer(once, { type: 'rejection.dismissed' }).rejection).toBeNull();
  });
});
