import { describe, expect, it } from "vitest";
import { clampPanelWidth, DEFAULT_PANEL_WIDTH, MIN_PANEL_WIDTH, parseStoredWidth, widthFromPointer } from "./panel-width.ts";

describe("clampPanelWidth", () => {
  it("keeps a width that fits", () => {
    expect(clampPanelWidth(600, 1400)).toBe(600);
  });
  it("never goes below the minimum", () => {
    expect(clampPanelWidth(100, 1400)).toBe(MIN_PANEL_WIDTH);
  });
  it("leaves the page at least 360px", () => {
    expect(clampPanelWidth(1300, 1400)).toBe(1040);
  });
  it("prefers the minimum panel on a very narrow viewport", () => {
    expect(clampPanelWidth(500, 500)).toBe(MIN_PANEL_WIDTH);
  });
  it("falls back to the default for a non-number and rounds fractions", () => {
    expect(clampPanelWidth(Number.NaN, 1400)).toBe(DEFAULT_PANEL_WIDTH);
    expect(clampPanelWidth(500.6, 1400)).toBe(501);
  });
});

describe("widthFromPointer", () => {
  it("measures from the pointer to the right edge, within limits", () => {
    expect(widthFromPointer(800, 1400)).toBe(600);
    expect(widthFromPointer(1350, 1400)).toBe(MIN_PANEL_WIDTH);
    expect(widthFromPointer(10, 1400)).toBe(1040);
  });
});

describe("parseStoredWidth", () => {
  it("reads whole pixel counts and rejects anything else", () => {
    expect(parseStoredWidth("640")).toBe(640);
    expect(parseStoredWidth(null)).toBe(DEFAULT_PANEL_WIDTH);
    expect(parseStoredWidth("wide")).toBe(DEFAULT_PANEL_WIDTH);
    expect(parseStoredWidth("-5")).toBe(DEFAULT_PANEL_WIDTH);
  });
});
