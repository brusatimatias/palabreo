import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copy } from '../../src/copy';
import { GameStage } from '../../src/features/game/GameStage';
import { initialGameViewState, type GameViewState } from '../../src/features/game/state';
import type { SocketStatus } from '../../src/realtime/socket';
import { juli } from './messages';

afterEach(cleanup);

const round: NonNullable<GameViewState['round']> = {
  level: 3,
  region: 'general',
  tiles: [...'camino'].map((letter, id) => ({ id, letter })),
  liveFound: [],
  slots: [
    { index: 0, length: 3, found: null, revealed: null },
    { index: 1, length: 6, found: null, revealed: null },
  ],
  goal: 1,
  goalReached: false,
  endsAt: Date.now() + 60_000,
  remainingMs: null,
  locks: [],
};

function stage(game: Partial<GameViewState>, socketStatus: SocketStatus = 'open') {
  const onToastDone = vi.fn();
  render(
    <GameStage
      game={{ ...initialGameViewState, synced: true, ...game }}
      socketStatus={socketStatus}
      onToastDone={onToastDone}
    />,
  );
  return onToastDone;
}

describe('GameStage', () => {
  it('says it is connecting until the first snapshot', () => {
    stage({ synced: false });
    expect(screen.getByText(copy.dashboard.connecting)).toBeTruthy();
    expect(screen.queryByRole('timer')).toBeNull();
  });

  it('waits for a game with the logo', () => {
    stage({ phase: 'idle', round });
    expect(screen.getByText(copy.game.waiting)).toBeTruthy();
    expect(screen.getByRole('img', { name: copy.brand })).toBeTruthy();
    // An idle phase never shows the last round's board.
    expect(screen.queryByRole('group', { name: copy.board.letters })).toBeNull();
  });

  it('shows the board and the found toast while playing', () => {
    stage({
      phase: 'playing',
      round,
      toasts: [{ id: 1, word: 'cam', player: juli, points: 5, isFullWord: false }],
    });
    const area = screen.getByRole('region', { name: copy.game.label });
    expect(area.dataset.phase).toBe('playing');
    expect(screen.getByRole('timer')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('status').textContent).toContain('CAM');
  });

  it('veils the board while paused', () => {
    stage({ phase: 'paused', round: { ...round, endsAt: null, remainingMs: 30_000 } });
    expect(screen.getByText(copy.paused)).toBeTruthy();
  });

  it('shows the level-end screen under the board, which keeps the answers', () => {
    stage({
      phase: 'levelEnd',
      round,
      levelEnd: {
        level: 3,
        result: 'passed',
        stars: 2,
        found: 1,
        total: 2,
        levelTop: [],
        nextRoundAt: null,
      },
      toasts: [{ id: 1, word: 'cam', player: juli, points: 5, isFullWord: false }],
    });
    expect(screen.getByRole('dialog', { name: copy.levelEnd.passed })).toBeTruthy();
    expect(screen.getByRole('list', { name: copy.board.answers })).toBeTruthy();
    // The band shows the end screen instead of a late toast.
    expect(screen.queryByText(/CAM/)).toBeNull();
  });

  it('flags a lost connection in a corner', () => {
    stage({ phase: 'playing', round }, 'offline');
    expect(screen.getByText(copy.dashboard.offline)).toBeTruthy();
    expect(screen.getByRole('timer')).toBeTruthy();
  });

  it('replaces the lost round with a restarting notice while the server restarts (§12)', () => {
    const onCountdownTick = vi.fn();
    render(
      <GameStage
        game={{
          ...initialGameViewState,
          synced: true,
          chat: 'restarting',
          phase: 'playing',
          round: { ...round, endsAt: Date.now() + 5_000 },
        }}
        socketStatus="offline"
        onToastDone={vi.fn()}
        onCountdownTick={onCountdownTick}
      />,
    );
    expect(screen.getByText(copy.game.restarting)).toBeTruthy();
    expect(screen.queryByRole('timer')).toBeNull();
    // The restart notice says it all: no generic lost-connection one on top.
    expect(screen.queryByText(copy.dashboard.offline)).toBeNull();
    expect(onCountdownTick).not.toHaveBeenCalled();
  });
});
