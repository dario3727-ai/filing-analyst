import { describe, expect, it } from "vitest";
import { isXbrl, sourceLabel } from "./citation.ts";

describe("sourceLabel", () => {
  it("labels a 10-K passage with its item, heading and pages", () => {
    expect(sourceLabel({ item: "7", fiscalYear: 2025, heading: "Inventory", pageStart: 36, pageEnd: 37 })).toBe("FY2025 10-K · Item 7 · Inventory · pp. 36–37");
    expect(sourceLabel({ item: "1A", fiscalYear: 2024, heading: null, pageStart: 12, pageEnd: 12 })).toBe("FY2024 10-K · Item 1A · p. 12");
  });
  it("leaves the page out when the filing's pages aren't known", () => {
    expect(sourceLabel({ item: "7", fiscalYear: 2025, heading: "Inventory", pageStart: 1, pageEnd: 1 })).toBe("FY2025 10-K · Item 7 · Inventory");
  });
  it("labels a 20-F passage with the item number printed in a 20-F", () => {
    const s = { item: "1A", fiscalYear: 2025, heading: null, pageStart: 12, pageEnd: 13 };
    expect(sourceLabel({ ...s, form: "20-F" })).toBe("FY2025 20-F · Item 3.D · pp. 12–13");
  });
  it("labels a reported XBRL figure", () => {
    const s = { item: "XBRL", fiscalYear: 2025, heading: "Revenue", pageStart: 0, pageEnd: 0 };
    expect(isXbrl(s)).toBe(true);
    expect(sourceLabel(s)).toBe("FY2025 reported financial data (XBRL) · Revenue");
  });
});
