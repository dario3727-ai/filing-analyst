/**
 * The quick animated scroll to a citation inside an open 10-K (decisions
 * 2026-12-02): long enough that the reader sees which way and how far the
 * citation took them, short enough not to wait for. Pure; the viewer runs
 * it frame by frame.
 */

export const MIN_SCROLL_MS = 300;
export const MAX_SCROLL_MS = 650;

/** Longer jumps get a little more time: 300 ms plus 1 ms per 100 px, at most 650 ms. */
export function scrollDuration(distancePx: number): number {
  return Math.min(MAX_SCROLL_MS, MIN_SCROLL_MS + Math.abs(distancePx) / 100);
}

/** Starts and ends gently, fast in the middle (t and the result run 0 → 1). */
export function easeInOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2;
}

/** Where the scroll should be `elapsedMs` into an animation from `from` to `to`. */
export function scrollPositionAt(from: number, to: number, elapsedMs: number, durationMs: number): number {
  if (durationMs <= 0) return to;
  return from + (to - from) * easeInOutCubic(elapsedMs / durationMs);
}
