import { describe, expect, it } from "vitest";
import { BOOK, rollKeyframes, rollPoses, ROLL_DISTANCE } from "./book-roll.ts";

/** Height above the ground of the book's lowest corner. */
function lowest(p: { y: number; degrees: number }): number {
  const a = (p.degrees * Math.PI) / 180;
  return p.y - (Math.abs(Math.sin(a)) * BOOK.width) / 2 - (Math.abs(Math.cos(a)) * BOOK.height) / 2;
}

describe("rollPoses", () => {
  const poses = rollPoses();

  it("keeps the book on the ground all the way", () => {
    for (const p of poses) expect(lowest(p)).toBeCloseTo(0, 6);
  });

  it("rolls once around to the right, ending upright", () => {
    expect(poses[0]).toMatchObject({ at: 0, x: 0, degrees: 0 });
    expect(poses.at(-1)).toMatchObject({ at: 100, degrees: 360 });
    expect(ROLL_DISTANCE).toBeCloseTo(2 * (BOOK.width + BOOK.height), 6);
    for (let i = 1; i < poses.length; i++) {
      expect(poses[i]!.at).toBeGreaterThanOrEqual(poses[i - 1]!.at);
      expect(poses[i]!.x).toBeGreaterThanOrEqual(poses[i - 1]!.x - 1e-9);
    }
  });

  it("writes them as CSS", () => {
    expect(rollKeyframes("roll")).toMatch(/^@keyframes roll\{0%\{transform:translate\(0px,0px\) rotate\(0deg\)\}.*100%\{transform:translate\(280px,0px\) rotate\(360deg\)\}\}$/);
  });
});
