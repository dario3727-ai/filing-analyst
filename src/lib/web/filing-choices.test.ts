import { describe, expect, it } from "vitest";
import { companyInPath, filingLabel, parseTicker, toFilingChoices } from "./filing-choices.ts";

describe("toFilingChoices", () => {
  it("keeps downloaded 10-Ks only, newest first", () => {
    const choices = toFilingChoices({ ticker: "TGT", name: "TARGET CORP" }, [
      { id: "7", fiscal_year: 2024, form: "10-K", storage_path: "tgt/2024.htm" },
      { id: 9, fiscal_year: 2022, form: "10-K", storage_path: null },
      { id: 8, fiscal_year: 2025, form: "10-K", storage_path: "tgt/2025.htm" },
    ]);
    expect(choices).toEqual({
      ticker: "TGT",
      companyName: "TARGET CORP",
      filings: [
        { id: 8, fiscalYear: 2025, form: "10-K" },
        { id: 7, fiscalYear: 2024, form: "10-K" },
      ],
    });
    expect(filingLabel(choices.companyName, choices.filings[0]!)).toBe("TARGET CORP FY2025 10-K");
  });
});

describe("parseTicker", () => {
  it("upper-cases tickers and rejects anything else", () => {
    expect(parseTicker("tgt")).toBe("TGT");
    expect(parseTicker("BRK.B")).toBe("BRK.B");
    expect([parseTicker(null), parseTicker(""), parseTicker("1ABC"), parseTicker("a b"), parseTicker("TOOLONGTICKER")]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe("companyInPath", () => {
  it("reads the company from a company page address, and nothing from others", () => {
    expect(companyInPath("/company/tgt")).toBe("TGT");
    expect(companyInPath("/company/BRK-B")).toBe("BRK-B");
    expect(companyInPath("/")).toBeNull();
    expect(companyInPath("/company")).toBeNull();
  });
});
