import { describe, expect, it } from "vitest";
import type { FilingRecord } from "../sec/submissions.ts";
import { classifyNoAnnualReport, NoAnnualReportError, noAnnualReportFromRunError, NO_ANNUAL_REPORT } from "./no-annual-report.ts";

const filing = (form: string): FilingRecord => ({
  accessionNumber: "0000000000-26-000001",
  filingDate: "2026-03-01",
  reportDate: "",
  form,
  primaryDocument: "a.htm",
  isInlineXbrl: false,
});

describe("classifyNoAnnualReport", () => {
  it("tells foreign filers, funds and the rest apart (forms seen on TSM, BABA and SPY)", () => {
    expect(classifyNoAnnualReport([filing("6-K"), filing("20-F")], "3674")).toBe("foreign");
    expect(classifyNoAnnualReport([filing("40-F")], "1311")).toBe("foreign");
    expect(classifyNoAnnualReport([filing("N-CEN"), filing("N-CSR")], null)).toBe("fund");
    expect(classifyNoAnnualReport([filing("8-K")], null)).toBe("fund");
    expect(classifyNoAnnualReport([filing("8-K"), filing("10-Q")], "7372")).toBe("none");
  });
});

describe("NoAnnualReportError", () => {
  it("carries a message naming the company, which a stored run error gives back", () => {
    const error = new NoAnnualReportError("fund", "SPDR S&P 500 ETF TRUST");
    expect(error.message).toMatch(/^SPDR S&P 500 ETF TRUST is a fund or trust/);
    expect(noAnnualReportFromRunError(`${NO_ANNUAL_REPORT}: ${error.message}`)).toBe(error.message);
    // Refusals from before foreign reports were read no longer hold.
    expect(
      noAnnualReportFromRunError(
        `${NO_ANNUAL_REPORT}: TSMC is a foreign company: it files its annual report on Form 20-F or 40-F, not a 10-K. Filer reads 10-Ks only for now.`,
      ),
    ).toBeNull();
    expect(noAnnualReportFromRunError("SEC returned HTTP 500")).toBeNull();
    expect(noAnnualReportFromRunError(null)).toBeNull();
  });
});
