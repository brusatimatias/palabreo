import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@palabreo/shared';
import {
  initialOverlayState,
  type OverlayState,
  overlayReducer,
  shuffledTiles,
  TOAST_QUEUE_MAX,
} from '../../src/features/overlay/state';
import { juli, pepe, roundStarted, snapshot, T0, wordFound } from './messages';

/** Applies messages in order, each received at `receivedAt` (local time). */
function run(messages: ServerMessage[], receivedAt = T0, from = initialOverlayState): OverlayState {
  return messages.reduce(
    (state, message) => overlayReducer(state, { type: 'message', message, receivedAt }),
    from,
  );
}

const started = () => run([snapshot(), roundStarted()]);

describe('overlayReducer: snapshot', () => {
  it('starts unsynced and takes everything from the snapshot', () => {
    expect(initialOverlayState.synced).toBe(false);
    const state = run([
      snapshot({
        phase: 'idle',
        connection: 'error',
        overlay: { layout: 'compact', soundEnabled: false },
      }),
    ]);
    expect(state).toMatchObject({
      synced: true,
      phase: 'idle',
      chat: 'error',
      layout: 'compact',
      soundEnabled: false,
      round: null,
    });
  });

  it('keeps the clock offset from serverNow', () => {
    // The server is 5 s ahead of this browser.
    const state = run([snapshot({ serverNow: T0 + 5_000 })], T0);
    expect(state.clockOffset).toBe(5_000);
  });

  it('rebuilds a running round, its tiles and lock durations', () => {
    const state = run([
      snapshot({
        phase: 'playing',
        round: {
          level: 3,
          region: 'rioplatense',
          letters: ['a', 'b', 'a'].concat(['c', 'd', 'e']),
          slots: [{ index: 0, length: 3, found: null, revealed: null }],
          goal: 1,
          goalReached: false,
          endsAt: T0 + 60_000,
          remainingMs: null,
          locks: [{ player: juli, releasesAt: T0 + 9_000, remainingMs: null }],
        },
      }),
    ]);
    expect(state.round?.tiles.map((tile) => tile.letter).join('')).toBe('abacde');
    expect(new Set(state.round?.tiles.map((tile) => tile.id)).size).toBe(6);
    expect(state.round?.liveFound).toEqual([]);
    // Joining mid-lock: the time left is the best duration known.
    expect(state.round?.locks[0]).toMatchObject({ releasesAt: T0 + 9_000, durationMs: 9_000 });
  });

  it('keeps the round key, tile ids and live finds for a snapshot of the same round', () => {
    const before = run([wordFound(1, 'cama')], T0, started());
    const state = run(
      [
        snapshot({
          phase: 'playing',
          round: {
            level: 1,
            region: 'general',
            // Same seed letters, in another order (a shuffle happened meanwhile).
            letters: ['o', 'n', 'i', 'm', 'a', 'c'],
            slots: [
              { index: 0, length: 3, found: null, revealed: null },
              {
                index: 1,
                length: 4,
                found: { word: 'cama', player: juli, points: 5, isFullWord: false },
                revealed: null,
              },
              { index: 2, length: 6, found: null, revealed: null },
            ],
            goal: 2,
            goalReached: false,
            endsAt: T0 + 120_000,
            remainingMs: null,
            locks: [],
          },
        }),
      ],
      T0,
      before,
    );
    expect(state.roundKey).toBe(before.roundKey);
    expect(state.round?.liveFound).toEqual([1]);
    const idOf = (round: OverlayState['round'], letter: string) =>
      round?.tiles.find((tile) => tile.letter === letter)?.id;
    for (const letter of 'camino')
      expect(idOf(state.round, letter)).toBe(idOf(before.round, letter));
  });

  it('clears queued toasts and bumps the round key', () => {
    const before = run([wordFound(0, 'mía')], T0, started());
    expect(before.toasts).toHaveLength(1);
    const after = run([snapshot()], T0, before);
    expect(after.toasts).toEqual([]);
    expect(after.roundKey).toBe(before.roundKey + 1);
  });
});

describe('overlayReducer: round', () => {
  it('starts a round with empty slots and a new round key', () => {
    const before = run([snapshot()]);
    const state = run([roundStarted()], T0, before);
    expect(state.phase).toBe('playing');
    expect(state.roundKey).toBe(before.roundKey + 1);
    expect(state.round).toMatchObject({ level: 1, goal: 2, goalReached: false, locks: [] });
    expect(state.round?.slots.every((slot) => !slot.found && !slot.revealed)).toBe(true);
  });

  it('fills a slot, queues a toast and marks the slot as found live', () => {
    const state = run([wordFound(1, 'cama')], T0, started());
    expect(state.round?.slots[1]?.found).toMatchObject({ word: 'cama', player: juli, points: 5 });
    expect(state.round?.liveFound).toEqual([1]);
    expect(state.toasts).toMatchObject([{ word: 'cama', id: 1 }]);
  });

  it('keeps at most 3 toasts, dropping the oldest waiting one, never the one on screen', () => {
    const words = ['uno', 'dos', 'tres', 'cuatro', 'cinco'];
    const state = run(
      words.map((word, index) => wordFound(index % 3, word)),
      T0,
      started(),
    );
    expect(state.toasts).toHaveLength(TOAST_QUEUE_MAX);
    expect(state.toasts.map((toast) => toast.word)).toEqual(['uno', 'cuatro', 'cinco']);
    const dismissed = overlayReducer(state, { type: 'toast.dismissed', id: state.toasts[0]!.id });
    expect(dismissed.toasts.map((toast) => toast.word)).toEqual(['cuatro', 'cinco']);
  });

  it('adds, replaces and releases locks', () => {
    const lock = (player: typeof juli, releasesAt: number): ServerMessage => ({
      type: 'lock.added',
      player,
      releasesAt,
      serverNow: T0,
    });
    let state = run([lock(juli, T0 + 15_000), lock(pepe, T0 + 15_000)], T0, started());
    expect(state.round?.locks.map((l) => l.player.username)).toEqual(['juli', 'pepe']);
    expect(state.round?.locks[0]?.durationMs).toBe(15_000);

    state = run([lock(juli, T0 + 10_000)], T0, state);
    expect(state.round?.locks.map((l) => l.player.username)).toEqual(['pepe', 'juli']);

    state = run([{ type: 'lock.released', player: pepe }], T0, state);
    expect(state.round?.locks.map((l) => l.player.username)).toEqual(['juli']);
  });

  it('marks the goal', () => {
    const state = run([{ type: 'goal.reached', level: 1 }], T0, started());
    expect(state.round?.goalReached).toBe(true);
  });

  it('keeps tile ids through a shuffle', () => {
    const before = started();
    const state = run(
      [{ type: 'letters.shuffled', letters: ['o', 'n', 'i', 'm', 'a', 'c'] }],
      T0,
      before,
    );
    const idOf = (round: OverlayState['round'], letter: string) =>
      round?.tiles.find((tile) => tile.letter === letter)?.id;
    expect(state.round?.tiles.map((tile) => tile.letter).join('')).toBe('onimac');
    for (const letter of 'camino')
      expect(idOf(state.round, letter)).toBe(idOf(before.round, letter));
    expect(state.roundKey).toBe(before.roundKey);
  });
});

describe('overlayReducer: pause', () => {
  it('freezes the timer and every lock, then resumes with the new deadlines', () => {
    const locked = run(
      [{ type: 'lock.added', player: juli, releasesAt: T0 + 15_000, serverNow: T0 }],
      T0,
      started(),
    );
    // Paused 5 s later (local clock in step with the server).
    const paused = run([{ type: 'game.paused', remainingMs: 70_000 }], T0 + 5_000, locked);
    expect(paused.phase).toBe('paused');
    expect(paused.round).toMatchObject({ endsAt: null, remainingMs: 70_000 });
    expect(paused.round?.locks[0]).toMatchObject({ releasesAt: null, remainingMs: 10_000 });

    const resumed = run(
      [
        {
          type: 'game.resumed',
          endsAt: T0 + 100_000,
          locks: [{ player: juli, releasesAt: T0 + 40_000 }],
          serverNow: T0 + 30_000,
        },
      ],
      T0 + 30_000,
      paused,
    );
    expect(resumed.phase).toBe('playing');
    expect(resumed.round).toMatchObject({ endsAt: T0 + 100_000, remainingMs: null });
    // The ring keeps the lock's full length, not the time left at resume.
    expect(resumed.round?.locks[0]).toMatchObject({
      releasesAt: T0 + 40_000,
      remainingMs: null,
      durationMs: 15_000,
    });
  });
});

describe('overlayReducer: end of round', () => {
  const roundEnded = (result: 'passed' | 'failed'): ServerMessage => ({
    type: 'round.ended',
    level: 1,
    result,
    stars: result === 'passed' ? 1 : 0,
    found: 1,
    total: 3,
    missed: [
      { slotIndex: 1, word: 'cama' },
      { slotIndex: 2, word: 'camino' },
    ],
    levelTop: [{ player: juli, points: 5, words: 1 }],
    nextRoundAt: result === 'passed' ? T0 + 8_000 : null,
    serverNow: T0,
  });

  it('reveals the missed words, stops the timer and clears locks and toasts', () => {
    const playing = run(
      [
        wordFound(0, 'mía'),
        { type: 'lock.added', player: juli, releasesAt: T0 + 15_000, serverNow: T0 },
      ],
      T0,
      started(),
    );
    const state = run([roundEnded('passed')], T0, playing);
    expect(state.phase).toBe('levelEnd');
    expect(state.round?.slots.map((slot) => slot.revealed)).toEqual([null, 'cama', 'camino']);
    expect(state.round).toMatchObject({ endsAt: null, remainingMs: null, locks: [] });
    expect(state.toasts).toEqual([]);
    expect(state.levelEnd).toEqual({
      level: 1,
      result: 'passed',
      stars: 1,
      found: 1,
      total: 3,
      levelTop: [{ player: juli, points: 5, words: 1 }],
      nextRoundAt: T0 + 8_000,
    });
  });

  it('ends the game after a failed round', () => {
    const state = run(
      [roundEnded('failed'), { type: 'game.over', reason: 'goalMissed', level: 1, topPlayers: [] }],
      T0,
      started(),
    );
    expect(state.phase).toBe('gameOver');
    expect(state.gameOver).toEqual({ reason: 'goalMissed', level: 1, topPlayers: [] });
    expect(state.levelEnd?.result).toBe('failed');
  });
});

describe('overlayReducer: other messages', () => {
  it('follows the chat status and the server clock in pongs', () => {
    let state = run([{ type: 'connection.status', status: 'connecting' }], T0, started());
    expect(state.chat).toBe('connecting');
    state = run([{ type: 'pong', serverNow: T0 + 2_000 }], T0, state);
    expect(state.clockOffset).toBe(2_000);
  });

  it('ignores round events when there is no round', () => {
    const idle = run([snapshot()]);
    expect(run([wordFound(0, 'mía')], T0, idle).round).toBeNull();
    expect(run([{ type: 'goal.reached', level: 1 }], T0, idle)).toEqual(idle);
  });
});

describe('shuffledTiles', () => {
  it('gives repeated letters the ids of distinct tiles', () => {
    const tiles = [
      { id: 0, letter: 'a' },
      { id: 1, letter: 'n' },
      { id: 2, letter: 'a' },
    ];
    const next = shuffledTiles(tiles, ['a', 'a', 'n']);
    expect(next).toEqual([
      { id: 0, letter: 'a' },
      { id: 2, letter: 'a' },
      { id: 1, letter: 'n' },
    ]);
  });

  it('creates a fresh id for a letter it has never seen', () => {
    const next = shuffledTiles([{ id: 4, letter: 'a' }], ['b']);
    expect(next).toEqual([{ id: 5, letter: 'b' }]);
  });
});
