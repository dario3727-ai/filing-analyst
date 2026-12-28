import { describe, expect, it } from "vitest";
import type { IntroFiling, IntroRow } from "../intro/state.ts";
import { isReady, loadPlan, reportsToLoad } from "./plan.ts";

const filing = (fiscal_year: number, status = "listed", form = "10-K"): IntroFiling => ({ id: fiscal_year, fiscal_year, form, status });
const years = (r: { year: number }[]) => r.map((x) => x.year);
const written: IntroRow = { filing_id: 2025, status: "written", sentences: [] };
const on = { text: true, intros: true };

describe("reportsToLoad", () => {
  it("takes the two newest when none are downloaded", () => {
    expect(years(reportsToLoad([filing(2023), filing(2025), filing(2024)], []))).toEqual([2025, 2024]);
    expect(years(reportsToLoad([filing(2025)], []))).toEqual([2025]);
  });

  it("uses what is downloaded, however many", () => {
    expect(reportsToLoad([filing(2025, "embedded"), filing(2024, "embedded"), filing(2023)], [2024, 2025])).toEqual([]);
    // Western Alliance: one older report in use, nothing to finish.
    expect(reportsToLoad([filing(2025), filing(2021), filing(2020, "embedded"), filing(2019)], [2020])).toEqual([]);
  });

  it("finishes a load that stopped after the newest report", () => {
    expect(years(reportsToLoad([filing(2025, "embedded"), filing(2024), filing(2023)], [2025]))).toEqual([2024]);
  });

  it("skips a report that can't be read, and gives up after two", () => {
    expect(years(reportsToLoad([filing(2025, "failed"), filing(2024), filing(2023)], []))).toEqual([2024, 2023]);
    expect(reportsToLoad([filing(2025, "failed"), filing(2024, "failed"), filing(2023)], [])).toEqual([]);
  });

  it("never leaves a gap, and leaves out forms whose text isn't read", () => {
    expect(years(reportsToLoad([filing(2025), filing(2023)], []))).toEqual([2025]);
    expect(reportsToLoad([filing(2025, "listed", "40-F")], [])).toEqual([]);
  });
});

describe("loadPlan", () => {
  it("is ready once the reports, comparisons and intro are there", () => {
    const filings = [filing(2025, "embedded"), filing(2024, "embedded")];
    expect(isReady(loadPlan({ filings, intros: [written], textYears: [2024, 2025], uncompared: 0 }, on))).toBe(true);
    expect(loadPlan({ filings, intros: [], textYears: [2024, 2025], uncompared: 1 }, on)).toMatchObject({ reports: [], pairs: 1, intro: true });
  });

  it("doesn't wait for a newer intro while an older one is shown", () => {
    const filings = [filing(2026), filing(2025, "embedded"), filing(2024, "embedded")];
    expect(loadPlan({ filings, intros: [written], textYears: [2024, 2025], uncompared: 0 }, on).intro).toBe(false);
  });

  it("asks for nothing that is switched off", () => {
    const input = { filings: [filing(2025), filing(2024)], intros: [], textYears: [], uncompared: 0 };
    expect(isReady(loadPlan(input, { text: false, intros: false }))).toBe(true);
    expect(loadPlan(input, { text: false, intros: true })).toMatchObject({ reports: [], intro: true });
  });
});
