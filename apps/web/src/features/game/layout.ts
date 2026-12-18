/**
 * Columns for the answer slots, so they never scroll (§7.13): 2 to 4 by answer count (boards
 * have 15–40). The tile size then shrinks to fit the space the page leaves them.
 */
export function slotColumns(count: number): number {
  if (count <= 12) return 2;
  if (count <= 24) return 3;
  return 4;
}

/** Rows per column; slots fill each column top to bottom, so lengths stay grouped. */
export function slotRows(count: number, columns: number): number {
  return Math.max(1, Math.ceil(count / columns));
}

/** "1:05": minutes and seconds left, rounding up so 0:00 means the time is really over. */
export function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Below this the timer turns coral and pulses (§7.5). */
export const LOW_TIME_MS = 15_000;
