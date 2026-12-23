import { describe, expect, it } from "vitest";
import { introState, type IntroRow } from "./state.ts";

const filing = (id: number, fiscal_year: number, form = "10-K", status = "embedded") => ({ id, fiscal_year, form, status });
const row = (filing_id: number, status: IntroRow["status"] = "written"): IntroRow => ({ filing_id, status, sentences: [{ text: `from ${filing_id}`, sources: ["x"] }] });

describe("introState", () => {
  it("shows the newest report's intro and writes nothing", () => {
    const s = introState([filing(1, 2024), filing(2, 2025)], [row(1), row(2)]);
    expect(s.shown?.filing.id).toBe(2);
    expect(s).toMatchObject({ write: null, note: null });
  });

  it("asks for one from the newest report, not an older downloaded one", () => {
    expect(introState([filing(1, 2020), filing(2, 2025, "10-K", "listed")], [])).toMatchObject({ shown: null, write: { id: 2 }, note: null });
  });

  it("keeps last year's intro up while a new report's is written", () => {
    const s = introState([filing(2, 2025), filing(1, 2024)], [row(1)]);
    expect(s.shown?.filing.id).toBe(1);
    expect(s.write?.id).toBe(2);
  });

  it.each([
    ["a 40-F", [filing(1, 2025, "40-F")], [], "Form 40-F"],
    ["an unreadable report", [filing(1, 2025, "20-F", "failed")], [], "FY2025 20-F"],
    ["a report without a Business section", [filing(1, 2025)], [row(1, "no_business")], "Business section"],
    ["rejected drafts", [filing(1, 2025)], [row(1, "rejected")], "checks"],
  ])("explains %s and doesn't try again", (_, filings, intros, words) => {
    const s = introState(filings, intros);
    expect(s).toMatchObject({ shown: null, write: null });
    expect(s.note).toContain(words);
  });

  it("shows an older intro rather than a note", () => {
    const s = introState([filing(2, 2025), filing(1, 2024)], [row(1), row(2, "rejected")]);
    expect(s).toMatchObject({ write: null, note: null });
    expect(s.shown?.filing.id).toBe(1);
  });

  it("says nothing for a company with no annual report", () => {
    expect(introState([], [])).toEqual({ shown: null, write: null, note: null });
  });
});
