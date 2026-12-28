import { describe, expect, it } from "vitest";
import { trendLine } from "./trend.ts";

describe("trendLine", () => {
  it("runs from the oldest value on the left to the newest on the right", () => {
    // 0 at the bottom (y 21), the highest value at the top (y 3).
    expect(trendLine([50, 100])).toEqual({ path: "M3 12h0L85 3", last: { x: 85, y: 3 }, zeroY: 21 });
  });

  it("puts losses below the zero line", () => {
    const t = trendLine([-100, 100])!;
    expect(t.zeroY).toBe(12);
    expect(t.path).toBe("M3 21h0L85 3");
  });

  it("breaks the line at a missing year instead of joining across it", () => {
    expect(trendLine([10, 10, null, 10, 10])!.path.match(/M/g)).toHaveLength(2);
  });

  it("marks the newest value there is, even when the last year is missing", () => {
    expect(trendLine([10, 20, null])!.last.x).toBe(44);
  });

  it("draws nothing with fewer than two values", () => {
    expect(trendLine([null, 5, null])).toBeNull();
    expect(trendLine([])).toBeNull();
  });

  it("copes with all zeros", () => {
    expect(trendLine([0, 0])).toMatchObject({ zeroY: 3, last: { x: 85, y: 3 } });
  });
});
