import { describe, expect, it } from "vitest";
import { loadFilingBytes } from "../../../tests/filing-fixtures";
import { splitRisks } from "../risks/split.ts";
import type { Block } from "./blocks.ts";
import { itemNumber } from "./items.ts";
import { parseFiling } from "./sections.ts";
import { sectionsFrom20F } from "./sections-20f.ts";

const toBlocks = (lines: [number, string][]): Block[] => lines.map(([page, text]) => ({ text, page, kind: "text" }));
const filler = (n: number, word = "text") => Array.from({ length: n }, () => word).join(" ");
const CONTENTS: [number, string][] = [
  [1, "Indicate which item: Item 17 ☐ Item 18 ☐"],
  [2, "ITEM 3. KEY INFORMATION 4"],
  [2, "3.D RISK FACTORS 4"],
  [2, "ITEM 4. INFORMATION ON THE COMPANY 9"],
  [2, "ITEM 5. OPERATING AND FINANCIAL REVIEW 20"],
  [2, "ITEM 11. MARKET RISK 40"],
  [2, "ITEM 18. FINANCIAL STATEMENTS 60"],
  [2, "ITEM 19. EXHIBITS 61"],
];
const BODY: [number, string][] = [
  [4, "ITEM 3. KEY INFORMATION"],
  [4, "C. Reasons for the Offer"],
  [4, "D. Risk Factors"],
  [4, filler(400, "risk")],
  [5, "D. Risk Factors"], // printed again atop the next page
  [5, "continued"],
  [5, filler(400, "risk")],
  [9, "ITEM 4. INFORMATION ON THE COMPANY"],
  [9, filler(2000, "business")],
  [10, "ITEM 4. INFORMATION ON THE COMPANY"],
  [10, filler(2000, "business")],
  [19, "ITEM 4A. UNRESOLVED STAFF COMMENTS"],
  [19, "None."],
  [20, "ITEM 5. OPERATING AND FINANCIAL REVIEW"],
  [20, filler(900, "results")],
  [20, "- 20 -"],
  [30, "ITEM 6. DIRECTORS"],
  [30, filler(500)],
  [40, "ITEM 11. MARKET RISK"],
  [40, filler(80, "currency")],
  [41, "ITEM 12. OTHER SECURITIES"],
  [60, "ITEM 18. FINANCIAL STATEMENTS"],
  [60, "See page F-1."],
  [61, "ITEM 19. EXHIBITS"],
  [61, "1.1 Articles of Association"],
];
const STATEMENTS: [number, string][] = [
  [62, "INDEX TO CONSOLIDATED FINANCIAL STATEMENTS"],
  [63, filler(3000, "note")],
];

describe("sectionsFrom20F", () => {
  const result = sectionsFrom20F(toBlocks([...CONTENTS, ...BODY, ...STATEMENTS]));
  const section = (item: string) => result.sections.find((s) => s.item === item)!;

  it("stores each 20-F item under its 10-K counterpart, past the contents list", () => {
    expect(result.missing).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.sections.map((s) => [s.item, s.title, s.pageStart])).toEqual([
      ["1", "INFORMATION ON THE COMPANY", 9],
      ["1A", "Risk Factors", 4],
      ["7", "OPERATING AND FINANCIAL REVIEW", 20],
      ["7A", "MARKET RISK", 40],
      ["8", "FINANCIAL STATEMENTS", 60],
    ]);
  });

  it("starts at the first heading and drops its repeats atop later pages (AstraZeneca, Novo Nordisk)", () => {
    expect(section("1").wordCount).toBe(4000);
    expect(section("1A").blocks.map((b) => b.text)).toEqual([filler(400, "risk"), filler(400, "risk")]);
    expect(section("7").wordCount).toBe(900); // without "- 20 -"
  });

  it("adds the statements printed after Item 19, but not the exhibit list", () => {
    expect(section("8").pageEnd).toBe(63);
    expect(section("8").blocks.map((b) => b.text.slice(0, 13))).toEqual(["See page F-1.", "INDEX TO CONS", "note note not"]);
  });

  it("finds nothing in a report with only a table of where each item is (Shell)", () => {
    const shell = sectionsFrom20F(toBlocks([...CONTENTS, [23, "Risk factors and risk management"], [23, filler(5000)]]));
    expect(shell.sections).toEqual([]);
    expect(shell.missing).toEqual(["1", "1A", "7", "7A", "8"]);
  });

  it("warns when an item only points to another document", () => {
    const r = sectionsFrom20F(toBlocks([[1, "ITEM 5. OPERATING REVIEW"], [1, "See our Annual Report, exhibit 15.1."], [2, "ITEM 6. DIRECTORS"]]));
    expect(r.warnings).toEqual([expect.stringMatching(/^Item 5 has only 6 words/)]);
  });
});

describe("a real 20-F (Spotify, fiscal 2025)", () => {
  const result = parseFiling(loadFilingBytes("SPOT", 2025), "20-F");

  it("finds all five sections with their text", () => {
    expect(result.missing).toEqual([]);
    expect(result.warnings).toEqual([]);
    const size = Object.fromEntries(result.sections.map((s) => [s.item, s.wordCount]));
    expect(size["1"]).toBeGreaterThan(4000);
    expect(size["1A"]).toBeGreaterThan(20000);
    expect(size["7"]).toBeGreaterThan(9000);
    expect(size["7A"]).toBeGreaterThan(500);
    expect(size["8"]).toBeGreaterThan(20000);
  });

  it("splits its risk factors into separate risks", () => {
    expect(splitRisks(result.sections.find((s) => s.item === "1A")!.blocks).length).toBeGreaterThan(50);
  });
});

describe("itemNumber", () => {
  it("gives the number printed in the document", () => {
    expect(["1", "1A", "7", "7A", "8"].map((i) => itemNumber(i, "20-F"))).toEqual(["4", "3.D", "5", "11", "18"]);
    expect(itemNumber("1A", "10-K")).toBe("1A");
  });
});
