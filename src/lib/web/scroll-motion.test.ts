import { describe, expect, it } from "vitest";
import { easeInOutCubic, MAX_SCROLL_MS, MIN_SCROLL_MS, scrollDuration, scrollPositionAt } from "./scroll-motion.ts";

describe("scrollDuration", () => {
  it("is quick for short jumps and capped for long ones, in either direction", () => {
    expect(scrollDuration(0)).toBe(MIN_SCROLL_MS);
    expect(scrollDuration(10_000)).toBe(400);
    expect(scrollDuration(-10_000)).toBe(400);
    expect(scrollDuration(200_000)).toBe(MAX_SCROLL_MS);
  });
});

describe("easeInOutCubic", () => {
  it("starts at 0, ends at 1, passes halfway at the middle and stays in range", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(2)).toBe(1);
    expect(easeInOutCubic(0.1)).toBeLessThan(0.1); // gentle start
  });
});

describe("scrollPositionAt", () => {
  it("moves from start to target over the duration, up or down", () => {
    expect(scrollPositionAt(1000, 5000, 0, 400)).toBe(1000);
    expect(scrollPositionAt(1000, 5000, 200, 400)).toBe(3000);
    expect(scrollPositionAt(1000, 5000, 400, 400)).toBe(5000);
    expect(scrollPositionAt(5000, 1000, 999, 400)).toBe(1000);
    expect(scrollPositionAt(0, 800, 10, 0)).toBe(800);
  });
});
