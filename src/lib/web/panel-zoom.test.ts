import { describe, expect, it } from "vitest";
import { parseStoredZoom, stepZoom, ZOOM_LEVELS } from "./panel-zoom.ts";

describe("parseStoredZoom", () => {
  it("reads a saved level and falls back to 100% for anything else", () => {
    expect(parseStoredZoom("150")).toBe(150);
    for (const bad of [null, "", "abc", "0", "5000", "101"]) expect(parseStoredZoom(bad)).toBe(100);
  });
});

describe("stepZoom", () => {
  it("moves one level at a time and stops at both ends", () => {
    expect(stepZoom(100, 1)).toBe(110);
    expect(stepZoom(100, -1)).toBe(90);
    expect(stepZoom(ZOOM_LEVELS.at(-1)!, 1)).toBe(200);
    expect(stepZoom(ZOOM_LEVELS[0], -1)).toBe(70);
  });
});
