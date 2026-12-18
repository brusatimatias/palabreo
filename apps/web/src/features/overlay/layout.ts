/** The overlay's design canvas (§7.6): everything is drawn in these pixels, then scaled. */
export const CANVAS_WIDTH = 1920;
export const CANVAS_HEIGHT = 1080;

/**
 * The board's two arrangements: `full` across the top, `compact` as a narrow column. The game
 * page's fluid layout replaces them (§7.13, plan step 12).
 */
export type BoardLayout = 'full' | 'compact';

/** Scale that fits the canvas inside a viewport without cropping. */
export function canvasScale(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 1;
  return Math.min(width / CANVAS_WIDTH, height / CANVAS_HEIGHT);
}

/**
 * Columns for the answer slots, so they never scroll (§7.6): 2 to 4 in `full` by answer count
 * (boards have 15–40); always 2 in the 640 px `compact` column, which has the height instead.
 */
export function slotColumns(count: number, layout: BoardLayout): number {
  if (layout === 'compact') return 2;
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
