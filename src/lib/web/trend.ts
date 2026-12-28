/**
 * The small line at the end of each row in the numbers tables: every stored
 * year (up to 10), oldest on the left. Pure: turns values into SVG points.
 * Zero is always inside the picture, so a flat-looking line really is flat
 * and a loss sits below the grey zero line.
 */
export const TREND_WIDTH = 88;
export const TREND_HEIGHT = 24;
const PAD = 3;

export interface Trend {
  /** SVG path. A year without a value breaks the line instead of being guessed. */
  path: string;
  /** The newest value's point. */
  last: { x: number; y: number };
  zeroY: number;
}

const round = (n: number) => Math.round(n * 10) / 10;

/** Null when fewer than two years have a value: there is no trend to draw. */
export function trendLine(values: readonly (number | null)[]): Trend | null {
  const known = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (known.length < 2) return null;
  const max = Math.max(0, ...known);
  const min = Math.min(0, ...known);
  const step = (TREND_WIDTH - 2 * PAD) / (values.length - 1);
  const yOf = (v: number) => round(PAD + ((max - v) / (max - min || 1)) * (TREND_HEIGHT - 2 * PAD));

  const parts: string[] = [];
  let last = { x: 0, y: 0 };
  let drawing = false;
  values.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) {
      drawing = false;
      return;
    }
    last = { x: round(PAD + i * step), y: yOf(v) };
    // "h0" gives a year with gaps on both sides a dot (round line ends).
    parts.push(drawing ? `L${last.x} ${last.y}` : `M${last.x} ${last.y}h0`);
    drawing = true;
  });
  return { path: parts.join(""), last, zeroY: yOf(0) };
}
