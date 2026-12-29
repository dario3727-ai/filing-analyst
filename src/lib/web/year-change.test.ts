import { describe, expect, it } from "vitest";
import type { Fact } from "../../metrics/resolve.ts";
import type { Standard } from "../../metrics/standard.ts";
import type { InputDef } from "../../metrics/types.ts";
import { describeChange, yearChange } from "./year-change.ts";

// Synthetic values, not any company's real figures.
const revenue: InputDef = {
  id: "revenue",
  label: "Revenue",
  kind: "duration",
  unit: "USD",
  tags: ["us-gaap:Revenues", "us-gaap:SalesRevenueNet", "ifrs-full:Revenue", "ifrs-full:RevenueFromContractsWithCustomers"].map((tag) => ({ tag })),
};
const eps: InputDef = { id: "eps", label: "Diluted EPS", kind: "duration", unit: "USD/shares", tags: [{ tag: "us-gaap:EarningsPerShareDiluted" }] };

const fact = (concept: string, fiscalYear: number, value: number, unit = "USD"): Fact => ({
  concept,
  unit,
  periodStart: concept === "us-gaap:Assets" ? null : `${fiscalYear}-01-01`,
  periodEnd: `${fiscalYear}-12-31`,
  fiscalYear,
  value,
});
const shares = (year: number, value: number) => fact("us-gaap:WeightedAverageNumberOfDilutedSharesOutstanding", year, value, "shares");
const perShare = (year: number, value: number) => fact("us-gaap:EarningsPerShareDiluted", year, value, "USD/shares");
const all = (standard: Standard) => new Map<number, Standard>([[2024, standard], [2025, standard]]);
const change = (facts: Fact[], input = revenue, standards = all("us-gaap")) => yearChange(facts, input, 2025, "USD", standards);

describe("yearChange", () => {
  it("measures a rise and a fall from the year before", () => {
    expect(change([fact("us-gaap:Revenues", 2024, 100), fact("us-gaap:Revenues", 2025, 125)])?.fraction).toBeCloseTo(0.25);
    expect(change([fact("us-gaap:Revenues", 2024, 100), fact("us-gaap:Revenues", 2025, 80)])?.fraction).toBeCloseTo(-0.2);
  });

  it("passes -100% when a profit turns into a loss", () => {
    expect(change([fact("us-gaap:Revenues", 2024, 100), fact("us-gaap:Revenues", 2025, -50)])?.fraction).toBeCloseTo(-1.5);
  });

  it("gives nothing when a year is missing, or the year before was zero or a loss", () => {
    expect(change([fact("us-gaap:Revenues", 2025, 125)])).toBeNull();
    expect(change([fact("us-gaap:Revenues", 2024, 100)])).toBeNull();
    expect(change([fact("us-gaap:Revenues", 2024, 0), fact("us-gaap:Revenues", 2025, 125)])).toBeNull();
    expect(change([fact("us-gaap:Revenues", 2024, -10), fact("us-gaap:Revenues", 2025, 125)])).toBeNull();
  });

  it("adjusts per-share figures for a stock split", () => {
    const got = change([perShare(2024, 10), perShare(2025, 1.5), shares(2024, 100), shares(2025, 1000)], eps);
    expect(got).toMatchObject({ from: 1, to: 1.5, split: "10-for-1" });
    expect(got?.fraction).toBeCloseTo(0.5);
  });

  it("gives nothing for a per-share figure when the share count jumped without a clear split", () => {
    expect(change([perShare(2024, 10), perShare(2025, 5), shares(2024, 100), shares(2025, 170)], eps)).toBeNull();
  });

  it("doesn't measure across a change of accounting standard", () => {
    const facts = [fact("us-gaap:Revenues", 2024, 100), fact("ifrs-full:Revenue", 2025, 125)];
    expect(change(facts, revenue, new Map<number, Standard>([[2024, "us-gaap"], [2025, "ifrs-full"]]))).toBeNull();
  });

  it("under IFRS, doesn't compare two different tags", () => {
    const facts = [fact("ifrs-full:Revenue", 2024, 149), fact("ifrs-full:RevenueFromContractsWithCustomers", 2025, 209)];
    expect(change(facts, revenue, all("ifrs-full"))).toBeNull();
  });
});

describe("describeChange", () => {
  it.each([
    [0.0453, "up", "4.5%"],
    [-0.2, "down", "20.0%"],
    [11.5, "up", "1,150%"],
    [-1.5, "down", "150.0%"],
    [0.0004, "same", "0.0%"],
    [-0.0004, "same", "0.0%"],
  ])("%s → %s %s", (fraction, direction, text) => {
    expect(describeChange(fraction)).toEqual({ direction, text });
  });
});
