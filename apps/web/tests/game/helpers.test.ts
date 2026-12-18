import { describe, expect, it } from 'vitest';
import { clockOffset, msUntil, serverTime } from '../../src/features/game/clock';
import { formatClock, slotColumns, slotRows } from '../../src/features/game/layout';
import { lockProgress } from '../../src/features/game/progress';
import { juli } from './messages';

describe('clock', () => {
  it('converts between local and server time with the offset', () => {
    const offset = clockOffset(10_000, 7_000);
    expect(offset).toBe(3_000);
    expect(serverTime(7_000, offset)).toBe(10_000);
    expect(msUntil(15_000, 7_000, offset)).toBe(5_000);
    expect(msUntil(5_000, 7_000, offset)).toBe(0);
  });
});

describe('layout', () => {
  it('spreads 15–40 answers over 2–4 columns', () => {
    expect(slotColumns(12)).toBe(2);
    expect(slotColumns(13)).toBe(3);
    expect(slotColumns(24)).toBe(3);
    expect(slotColumns(25)).toBe(4);
    expect(slotColumns(40)).toBe(4);
    expect(slotRows(40, 4)).toBe(10);
    expect(slotRows(15, 2)).toBe(8);
  });

  it('shows minutes and seconds, rounding up', () => {
    expect(formatClock(120_000)).toBe('2:00');
    expect(formatClock(65_001)).toBe('1:06');
    expect(formatClock(9_000)).toBe('0:09');
    expect(formatClock(1)).toBe('0:01');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-5)).toBe('0:00');
  });
});

describe('lockProgress', () => {
  const lock = (releasesAt: number | null, remainingMs: number | null, durationMs = 10_000) => ({
    player: juli,
    releasesAt,
    remainingMs,
    durationMs,
  });

  it('runs from 1 to 0 with the server clock', () => {
    expect(lockProgress(lock(10_000, null), 0, 0)).toBe(1);
    expect(lockProgress(lock(10_000, null), 5_000, 0)).toBe(0.5);
    expect(lockProgress(lock(10_000, null), 2_000, 3_000)).toBe(0.5);
    expect(lockProgress(lock(10_000, null), 20_000, 0)).toBe(0);
  });

  it('stays frozen while paused and is safe without a duration', () => {
    expect(lockProgress(lock(null, 2_500), 99_999, 0)).toBe(0.25);
    expect(lockProgress(lock(10_000, null, 0), 0, 0)).toBe(0);
  });
});
