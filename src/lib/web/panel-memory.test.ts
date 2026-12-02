import { describe, expect, it } from "vitest";
import { MAX_REMEMBERED_SCROLLS, parsePanelMemory, scrollFor, withOpen, withScroll, type PanelMemory } from "./panel-memory.ts";

const saved: PanelMemory = { filingId: 8, ticker: "TGT", passageText: "Year-end inventory was", scroll: [[7, 100], [8, 5200]] };

describe("parsePanelMemory", () => {
  it("reads back what was saved", () => {
    expect(parsePanelMemory(JSON.stringify(saved))).toEqual(saved);
  });
  it("treats missing or malformed values as nothing saved", () => {
    expect(parsePanelMemory(null)).toBeNull();
    expect(parsePanelMemory("not json")).toBeNull();
    expect(parsePanelMemory(JSON.stringify({ filingId: -1, ticker: "TGT" }))).toBeNull();
    expect(parsePanelMemory(JSON.stringify({ filingId: 8, ticker: "<script>" }))).toBeNull();
  });
  it("drops bad scroll entries and an empty passage", () => {
    const raw = JSON.stringify({ filingId: 8, ticker: "TGT", passageText: "", scroll: [[8, 10], [0, 5], [9, -3], "x"] });
    expect(parsePanelMemory(raw)).toEqual({ filingId: 8, ticker: "TGT", passageText: null, scroll: [[8, 10]] });
  });
});

describe("scroll spots", () => {
  it("finds a 10-K's spot, or null when it hasn't been read", () => {
    expect(scrollFor(saved, 8)).toBe(5200);
    expect(scrollFor(saved, 99)).toBeNull();
    expect(scrollFor(null, 8)).toBeNull();
  });
  it("moves an updated 10-K to most recent and keeps at most the limit", () => {
    expect(withScroll(saved, 7, 300.4).scroll).toEqual([[8, 5200], [7, 300]]);
    let m = saved;
    for (let id = 100; id < 100 + MAX_REMEMBERED_SCROLLS; id++) m = withScroll(m, id, id);
    expect(m.scroll).toHaveLength(MAX_REMEMBERED_SCROLLS);
    expect(scrollFor(m, 7)).toBeNull();
  });
  it("switching 10-Ks keeps the saved spots", () => {
    expect(withOpen(saved, 7, "TGT", null)).toEqual({ filingId: 7, ticker: "TGT", passageText: null, scroll: saved.scroll });
    expect(withOpen(null, 7, "TGT", null).scroll).toEqual([]);
  });
});
