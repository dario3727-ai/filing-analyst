/**
 * The loading animation's motion: Filer's book icon rolling over on the spot
 * (decisions 2026-12-28). Each quarter turn tips the book over the corner on
 * the ground, then rests a moment; it moves up and down so that corner stays
 * on the ground, but not sideways. Written out as CSS keyframes, so the
 * browser plays it without any JavaScript. Pure.
 */

/** The book as drawn in its 24-unit icon, lines included; it is centered there. */
export const BOOK = { width: 18, height: 22, icon: 24 } as const;

export const TURN_SECONDS = 0.62;
const TURNS = 4;
export const TUMBLE_SECONDS = TURN_SECONDS * TURNS;
const SAMPLES = 10;
/** Share of each turn spent moving; the rest it lies still. */
const MOVING = 0.82;

export interface BookPose {
  /** 0–100 through the animation. */
  at: number;
  /** Height of the book's center above the ground, in icon units. */
  y: number;
  degrees: number;
}

/** Slow, fast, slow. */
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** Four quarter turns to the right: once around, back to where it started. */
export function tumblePoses(): BookPose[] {
  const poses: BookPose[] = [];
  for (let turn = 0; turn < TURNS; turn++) {
    // The side on the ground, and how high the book stands on it.
    const [base, tall] = turn % 2 === 0 ? [BOOK.width, BOOK.height] : [BOOK.height, BOOK.width];
    for (let i = 0; i <= SAMPLES; i++) {
      const angle = (ease(i / SAMPLES) * Math.PI) / 2;
      poses.push({
        at: (100 * (turn + (MOVING * i) / SAMPLES)) / TURNS,
        y: (base / 2) * Math.sin(angle) + (tall / 2) * Math.cos(angle),
        degrees: turn * 90 + (angle * 180) / Math.PI,
      });
    }
  }
  return [...poses, { ...poses.at(-1)!, at: 100 }];
}

const n = (value: number) => String(Math.round(value * 100) / 100 + 0);

/** The poses as `@keyframes`; heights in % of the icon, so one animation fits every size. */
export function tumbleKeyframes(name: string): string {
  const frames = tumblePoses().map(
    (p) => `${n(p.at)}%{transform:translateY(${n((100 * (BOOK.height / 2 - p.y)) / BOOK.icon)}%) rotate(${n(p.degrees)}deg)}`,
  );
  return `@keyframes ${name}{${frames.join("")}}`;
}
