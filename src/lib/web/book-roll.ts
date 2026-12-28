/**
 * The loading animation's motion: a book rolling along the ground, seen from
 * the front (decisions 2026-12-27). Each quarter turn pivots on the corner
 * touching the ground, slow at the top and fast as it falls, then rests a
 * moment. Written out as CSS keyframes, so the browser plays it without any
 * JavaScript. Pure.
 */
export const BOOK = { width: 60, height: 80, depth: 20 } as const;

const TURNS = 4;
const SAMPLES = 8;
/** Share of each turn's time spent lying still. */
const REST = 0.22;

export interface BookPose {
  /** 0–100 through the animation. */
  at: number;
  /** Center of the book: x from the start, y above the ground. */
  x: number;
  y: number;
  degrees: number;
}

/** Four quarter turns to the right: once around. */
export function rollPoses(width: number = BOOK.width, height: number = BOOK.height): BookPose[] {
  const poses: BookPose[] = [];
  let start = 0; // where the center stands before this turn
  for (let turn = 0; turn < TURNS; turn++) {
    // The side on the ground, and how high the book stands on it.
    const [base, tall] = turn % 2 === 0 ? [width, height] : [height, width];
    const pivot = start + base / 2;
    for (let i = 0; i <= SAMPLES; i++) {
      const t = i / SAMPLES;
      const angle = ((1 - Math.cos(Math.PI * t)) / 2) ** 1.4 * (Math.PI / 2);
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      poses.push({
        at: (100 * (turn + REST + (1 - REST) * t)) / TURNS,
        x: pivot - (base / 2) * cos + (tall / 2) * sin,
        y: (base / 2) * sin + (tall / 2) * cos,
        degrees: turn * 90 + (angle * 180) / Math.PI,
      });
    }
    start = pivot + tall / 2;
  }
  return [{ ...poses[0]!, at: 0 }, ...poses];
}

/** How far one trip goes, center to center. */
export const ROLL_DISTANCE = rollPoses().at(-1)!.x;

const n = (value: number) => String(Math.round(value * 100) / 100);

/** The poses as `@keyframes`, for a book standing at the left end of the ground. */
export function rollKeyframes(name: string): string {
  const frames = rollPoses().map(
    (p) => `${n(p.at)}%{transform:translate(${n(p.x)}px,${n(BOOK.height / 2 - p.y)}px) rotate(${n(p.degrees)}deg)}`,
  );
  return `@keyframes ${name}{${frames.join("")}}`;
}
