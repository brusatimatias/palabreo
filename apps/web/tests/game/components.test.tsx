import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { SlotState } from '@palabreo/shared';
import { copy } from '../../src/copy';
import { Board } from '../../src/features/game/Board';
import { EndScreen } from '../../src/features/game/EndScreen';
import { FoundToast, TOAST_EXIT_MS, TOAST_VISIBLE_MS } from '../../src/features/game/FoundToast';
import { LocksBar } from '../../src/features/game/LocksBar';
import { Slots } from '../../src/features/game/Slots';
import type { ViewLock, ViewRound, Toast } from '../../src/features/game/state';
import { juli, pepe } from './messages';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const slot = (index: number, overrides: Partial<SlotState> = {}): SlotState => ({
  index,
  length: 3,
  found: null,
  revealed: null,
  ...overrides,
});

function round(overrides: Partial<ViewRound> = {}): ViewRound {
  return {
    level: 2,
    region: 'rioplatense',
    tiles: [...'camino'].map((letter, id) => ({ id, letter })),
    liveFound: [],
    slots: [slot(0), slot(1), slot(2)],
    goal: 2,
    goalReached: false,
    endsAt: 90_000,
    remainingMs: null,
    locks: [],
    ...overrides,
  };
}

const board = (props: Partial<Parameters<typeof Board>[0]> = {}) =>
  render(
    <Board
      round={round()}
      now={0}
      clockOffset={0}
      paused={false}
      ended={false}
      roundKey={1}
      {...props}
    />,
  );

describe('Slots', () => {
  it('hands the CSS its columns, rows and longest answer, to size the tiles to fit', () => {
    const slots = Array.from({ length: 13 }, (_, index) =>
      slot(index, { length: index === 4 ? 7 : 3 }),
    );
    render(<Slots slots={slots} liveFound={[]} />);
    const list = screen.getByRole('list', { name: copy.board.answers });
    expect(list.style.getPropertyValue('--columns')).toBe('3');
    expect(list.style.getPropertyValue('--rows')).toBe('5');
    expect(list.style.getPropertyValue('--longest')).toBe('7');
  });
});

describe('Board', () => {
  it('shows the HUD, the letters and every slot', () => {
    board({
      round: round({
        slots: [
          slot(0, { found: { word: 'mía', player: juli, points: 5, isFullWord: false } }),
          slot(1),
          slot(2),
        ],
      }),
    });
    expect(screen.getByText(copy.hud.level(2))).toBeTruthy();
    expect(screen.getByText('Rioplatense')).toBeTruthy();
    expect(screen.getByRole('timer').textContent).toBe('1:30');
    expect(screen.getByText(copy.hud.progress(1, 3))).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('1');
    const letters = screen.getByRole('group', { name: copy.board.letters });
    const shown = [...letters.querySelectorAll('.letter')].map((letter) => letter.textContent);
    expect(shown.join('')).toBe('CAMINO');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('turns the timer coral under 15 s and shows 0:00 once the round ended', () => {
    board({ now: 80_000 });
    expect(screen.getByRole('timer').getAttribute('data-low')).toBe('true');
    expect(screen.getByRole('timer').classList.contains('pulse')).toBe(true);
    cleanup();
    // Paused: still coral, but no pulse behind the veil.
    board({ round: round({ endsAt: null, remainingMs: 9_000 }), paused: true });
    expect(screen.getByRole('timer').classList.contains('low')).toBe(true);
    expect(screen.getByRole('timer').classList.contains('pulse')).toBe(false);
    cleanup();
    board({ now: 0, ended: true });
    expect(screen.getByRole('timer').textContent).toBe('0:00');
    expect(screen.getByRole('timer').getAttribute('data-low')).toBe('false');
  });

  it('shows the time left while paused, under the "Pausa" veil', () => {
    board({ round: round({ endsAt: null, remainingMs: 42_000 }), paused: true, now: 999_999 });
    expect(screen.getByRole('timer').textContent).toBe('0:42');
    expect(screen.getByRole('status').textContent).toBe(copy.paused);
  });

  it('celebrates the goal', () => {
    board({ round: round({ goalReached: true }) });
    expect(screen.getByText(copy.hud.goalReached)).toBeTruthy();
  });

  it('animates only the slots found live', () => {
    const found = (word: string) => ({ word, player: juli, points: 5, isFullWord: false });
    board({
      round: round({
        slots: [slot(0, { found: found('mía') }), slot(1, { found: found('ama') }), slot(2)],
        liveFound: [1],
      }),
    });
    const animated = document.querySelectorAll('[data-animate="true"]');
    expect(animated).toHaveLength(1);
    expect(animated[0]!.getAttribute('aria-label')).toBe(copy.slots.found('ama', 'juli'));
  });
});

describe('LocksBar', () => {
  const lock = (n: number): ViewLock => ({
    player: { userId: `u${n}`, username: `jugador${n}` },
    releasesAt: 10_000,
    remainingMs: null,
    durationMs: 10_000,
  });

  it('shows up to 6 chips and the rest as +N', () => {
    render(
      <LocksBar locks={Array.from({ length: 8 }, (_, n) => lock(n))} now={0} clockOffset={0} />,
    );
    expect(screen.getAllByRole('img')).toHaveLength(6);
    expect(screen.getByLabelText(copy.locks.moreLabel(2)).textContent).toBe('+2');
  });

  it('has no +N when everything fits', () => {
    render(<LocksBar locks={[lock(1)]} now={0} clockOffset={0} />);
    expect(screen.getByRole('img', { name: copy.locks.locked('@jugador1') })).toBeTruthy();
    expect(screen.queryByText(/^\+/)).toBeNull();
  });
});

describe('FoundToast', () => {
  const toast = (id: number, overrides: Partial<Toast> = {}): Toast => ({
    id,
    word: 'canción',
    player: pepe,
    points: 18,
    isFullWord: false,
    ...overrides,
  });

  it('shows the head of the queue and hands it back when done', () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    render(<FoundToast toasts={[toast(1), toast(2)]} onDone={onDone} />);
    const shown = screen.getByRole('status');
    expect(shown.textContent).toBe(`${copy.toast.lead('@pepe')} CANCIÓN${copy.toast.tail(18)}`);
    expect(screen.getAllByRole('status')).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(TOAST_VISIBLE_MS + TOAST_EXIT_MS - 1);
    });
    expect(onDone).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onDone).toHaveBeenCalledWith(1);
  });

  it('marks a full word', () => {
    render(<FoundToast toasts={[toast(1, { isFullWord: true })]} onDone={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toContain(copy.toast.fullWord);
  });

  it('renders nothing with an empty queue', () => {
    const { container } = render(<FoundToast toasts={[]} onDone={vi.fn()} />);
    expect(container.childElementCount).toBe(0);
  });
});

describe('EndScreen', () => {
  const levelEnd = {
    level: 1,
    result: 'passed' as const,
    stars: 2,
    found: 10,
    total: 15,
    levelTop: [
      { player: juli, points: 30, words: 3 },
      { player: pepe, points: 20, words: 2 },
    ],
    nextRoundAt: 5_500,
  };

  it('celebrates a passed level with stars, words, top players and the countdown', () => {
    render(<EndScreen levelEnd={levelEnd} gameOver={null} now={0} clockOffset={0} />);
    expect(screen.getByRole('dialog', { name: copy.levelEnd.passed })).toBeTruthy();
    expect(screen.getByRole('img', { name: copy.levelEnd.stars(2) })).toBeTruthy();
    expect(document.querySelectorAll('[data-filled="true"]')).toHaveLength(2);
    expect(screen.getByText(copy.levelEnd.words(10, 15))).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      `juli${copy.levelEnd.points(30)}`,
      `pepe${copy.levelEnd.points(20)}`,
    ]);
    expect(screen.getByText(copy.levelEnd.next(6))).toBeTruthy();
  });

  it('says the next level is starting once the countdown is over', () => {
    render(<EndScreen levelEnd={levelEnd} gameOver={null} now={9_000} clockOffset={0} />);
    expect(screen.getByText(copy.levelEnd.starting)).toBeTruthy();
  });

  it('closes the game with the level reached and the game ranking', () => {
    render(
      <EndScreen
        levelEnd={{ ...levelEnd, result: 'failed', stars: 0, nextRoundAt: null }}
        gameOver={{
          reason: 'noBoards',
          level: 4,
          topPlayers: [{ player: pepe, points: 99, words: 9 }],
        }}
        now={0}
        clockOffset={0}
      />,
    );
    expect(screen.getByRole('dialog', { name: copy.gameOver.title })).toBeTruthy();
    expect(screen.getByText(new RegExp(copy.gameOver.reached(4)))).toBeTruthy();
    expect(screen.getByText(copy.gameOver.noBoards)).toBeTruthy();
    expect(screen.getByText(copy.gameOver.top)).toBeTruthy();
    expect(screen.queryByText(copy.levelEnd.starting)).toBeNull();
  });
});
