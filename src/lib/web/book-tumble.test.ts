import { describe, expect, it } from "vitest";
import { BOOK, tumbleKeyframes, tumblePoses } from "./book-tumble.ts";

/** Height above the ground of the book's lowest corner. */
function lowest(p: { y: number; degrees: number }): number {
  const a = (p.degrees * Math.PI) / 180;
  return p.y - (Math.abs(Math.sin(a)) * BOOK.width) / 2 - (Math.abs(Math.cos(a)) * BOOK.height) / 2;
}

describe("tumblePoses", () => {
  const poses = tumblePoses();

  it("keeps the book on the ground all the way", () => {
    for (const p of poses) expect(lowest(p)).toBeCloseTo(0, 6);
  });

  it("goes once around, only forward, and ends as it began, so it can repeat", () => {
    expect(poses[0]).toEqual({ at: 0, y: BOOK.height / 2, degrees: 0 });
    expect(poses.at(-1)!.at).toBe(100);
    expect(poses.at(-1)!.degrees).toBeCloseTo(360, 6);
    expect(poses.at(-1)!.y).toBeCloseTo(BOOK.height / 2, 6);
    for (let i = 1; i < poses.length; i++) {
      expect(poses[i]!.at).toBeGreaterThan(poses[i - 1]!.at);
      expect(poses[i]!.degrees).toBeGreaterThanOrEqual(poses[i - 1]!.degrees);
    }
  });

  it("writes them as CSS", () => {
    expect(tumbleKeyframes("t")).toMatch(/^@keyframes t\{0%\{transform:translateY\(0%\) rotate\(0deg\)\}.*100%\{transform:translateY\(0%\) rotate\(360deg\)\}\}$/);
  });
});
