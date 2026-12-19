// state.snapshot (§5.3, §5.4): what a client sees of the game, answers hidden until the end.
import { describe, expect, it } from 'vitest';
import { applyGuess, pauseGame, tick } from '../../src/engine';
import {
  buildRoomSnapshot,
  buildSnapshot,
  type SnapshotContext,
} from '../../src/realtime/snapshot';
import { CAMINO, SECOND, T0, guess, playing } from '../engine/fixtures';

const context: SnapshotContext = {
  connection: 'connected',
  soundEnabled: true,
  resumable: null,
  serverNow: T0 + 5 * SECOND,
};

describe('buildSnapshot', () => {
  it('shows an idle channel when no game was started', () => {
    expect(buildSnapshot(undefined, { ...context, resumable: { level: 4 } })).toEqual({
      type: 'state.snapshot',
      serverNow: T0 + 5 * SECOND,
      phase: 'idle',
      connection: 'connected',
      soundEnabled: true,
      round: null,
      levelEnd: null,
      gameOver: null,
      ranking: [],
      resumable: { level: 4 },
    });
  });

  it('sends slot lengths and found words, never the unfound answers, while playing', () => {
    const state = applyGuess(playing(), guess('ana', 'mano'), T0 + SECOND).state;
    const { round, phase, ranking } = buildSnapshot(state, context);

    expect(phase).toBe('playing');
    expect(round?.slots).toHaveLength(CAMINO.answers.length);
    expect(round?.slots[8]).toEqual({
      index: 8,
      length: 4,
      found: {
        word: 'mano',
        player: { userId: 'ana', username: 'ANA' },
        points: 6,
        isFullWord: false,
      },
      revealed: null,
    });
    expect(round?.slots.every((slot) => slot.revealed === null)).toBe(true);
    expect(JSON.stringify(round)).not.toContain('camion');
    expect(round).toMatchObject({ goal: 9, endsAt: T0 + 120 * SECOND, remainingMs: null });
    expect(round?.locks).toEqual([
      {
        player: { userId: 'ana', username: 'ANA' },
        releasesAt: T0 + 16 * SECOND,
        remainingMs: null,
      },
    ]);
    expect(ranking).toHaveLength(1);
  });

  it('freezes the timer and locks while paused', () => {
    const locked = applyGuess(playing(), guess('ana', 'mano'), T0 + SECOND).state;
    const { round, phase } = buildSnapshot(pauseGame(locked, T0 + 10 * SECOND).state, context);
    expect(phase).toBe('paused');
    expect(round).toMatchObject({ endsAt: null, remainingMs: 110 * SECOND });
    expect(round?.locks[0]).toMatchObject({ releasesAt: null, remainingMs: 6 * SECOND });
  });

  it('reveals the unfound answers after the round, with the result', () => {
    const ended = tick(playing(), T0 + 120 * SECOND).state;
    const snapshot = buildSnapshot(ended, context);
    expect(snapshot.phase).toBe('gameOver');
    expect(snapshot.round?.slots.map((slot) => slot.revealed)).toEqual(
      CAMINO.answers.map((answer) => answer.display),
    );
    expect(snapshot.levelEnd).toMatchObject({ result: 'failed', stars: 0 });
    expect(snapshot.gameOver).toMatchObject({ reason: 'goalMissed', level: 1 });
  });
});

describe('buildRoomSnapshot (§5.3, §13.6)', () => {
  const players = [{ id: 'p1', name: 'Juli', isHost: true, online: true }];

  it('carries the same game, the players, no sound and always a connected link', () => {
    const state = applyGuess(playing(), guess('ana', 'mano'), T0 + SECOND).state;
    const page = buildSnapshot(state, { ...context, connection: 'connecting' });
    const room = buildRoomSnapshot(
      state,
      { resumable: null, serverNow: context.serverNow },
      players,
    );

    expect(room).not.toHaveProperty('soundEnabled');
    expect(room.connection).toBe('connected');
    expect(room.players).toEqual(players);
    const { soundEnabled, connection, ...game } = page;
    expect(soundEnabled).toBe(true);
    expect(connection).toBe('connecting');
    expect(room).toEqual({ ...game, connection: 'connected', players });
  });

  it('shows an idle room with its saved level', () => {
    expect(buildRoomSnapshot(undefined, { resumable: { level: 3 }, serverNow: 1 }, [])).toEqual({
      type: 'state.snapshot',
      serverNow: 1,
      phase: 'idle',
      connection: 'connected',
      round: null,
      levelEnd: null,
      gameOver: null,
      ranking: [],
      resumable: { level: 3 },
      players: [],
    });
  });
});
