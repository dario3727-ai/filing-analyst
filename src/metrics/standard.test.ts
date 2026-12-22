import { describe, expect, it } from "vitest";
import { standardNote, type Standard } from "./standard.ts";

describe("standardNote", () => {
  const note = (years: [number, Standard][]) => standardNote("Acme", new Map(years), years.map(([y]) => y));

  it("says nothing for a US GAAP company", () => {
    expect(note([[2024, "us-gaap"], [2025, "us-gaap"]])).toBeNull();
  });
  it("explains IFRS", () => {
    expect(note([[2024, "ifrs-full"], [2025, "ifrs-full"]])).toMatch(/^Acme reports under IFRS/);
  });
  it("names the year a company switched", () => {
    expect(note([[2018, "us-gaap"], [2019, "ifrs-full"]])).toMatch(/follow US GAAP before FY2019 and IFRS from FY2019/);
  });
});
