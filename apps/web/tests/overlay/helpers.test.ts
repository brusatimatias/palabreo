import { describe, expect, it } from 'vitest';
import { clockOffset, msUntil, serverTime } from '../../src/features/overlay/clock';
import { canvasScale, formatClock, slotColumns, slotRows } from '../../src/features/overlay/layout';
import { lockProgress } from '../../src/features/overlay/progress';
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
  it('fits the 1920×1080 canvas without cropping', () => {
    expect(canvasScale(1920, 1080)).toBe(1);
    expect(canvasScale(1280, 720)).toBeCloseTo(2 / 3);
    // Wider than 16:9: the height decides.
    expect(canvasScale(3840, 1080)).toBe(1);
    expect(canvasScale(0, 0)).toBe(1);
  });

  it('spreads 15–40 answers over 2–4 columns in full, always 2 in compact', () => {
    expect(slotColumns(12, 'full')).toBe(2);
    expect(slotColumns(13, 'full')).toBe(3);
    expect(slotColumns(24, 'full')).toBe(3);
    expect(slotColumns(25, 'full')).toBe(4);
    expect(slotColumns(40, 'full')).toBe(4);
    expect(slotColumns(40, 'compact')).toBe(2);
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
