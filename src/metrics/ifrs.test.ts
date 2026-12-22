import { financialProfile } from "@/metrics/profiles/financial";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCompanyFacts, selectAnnualFacts } from "@/lib/sec/companyfacts";
import { buildXbrlPassages } from "@/lib/qa/xbrl-passages";
import { buildInputTable, Footnotes } from "@/lib/web/report";
import { reportingCurrency } from "@/metrics/currency";
import { computeRatios, conceptsUsedBy } from "@/metrics/engine";
import { allProfiles } from "@/metrics/profiles/index";
import { genericProfile } from "@/metrics/profiles/generic";
import { withIfrs } from "@/metrics/profiles/ifrs";
import { evaluateRedFlags } from "@/metrics/red-flags";
import { resolveInput, resolvePair, type Fact } from "@/metrics/resolve";
import { standardsByYear } from "@/metrics/standard";

/** Real 20-F figures from the SEC, cut down to the tags the profiles read. */
function load(ticker: string): Fact[] {
  const file = join(process.cwd(), "tests/fixtures/sec", `companyfacts-${ticker}-trimmed.json`);
  return selectAnnualFacts(parseCompanyFacts(JSON.parse(readFileSync(file, "utf8"))).facts).facts;
}
const input = (id: string) => genericProfile.inputs.find((i) => i.id === id)!;
const fact = (concept: string, fiscalYear: number, value: number, more: Partial<Fact> = {}): Fact => ({
  concept,
  unit: "USD",
  periodStart: `${fiscalYear}-01-01`,
  periodEnd: `${fiscalYear}-12-31`,
  fiscalYear,
  value,
  ...more,
});

describe("IFRS tag lists", () => {
  it("gives every input an IFRS option, after the US GAAP ones, in every profile", () => {
    for (const profile of allProfiles) {
      for (const i of profile.inputs) {
        const kinds = i.tags.map((t) => t.tag.split(":")[0]);
        expect(kinds, `${profile.id}/${i.id}`).toContain("ifrs-full");
        expect(kinds.lastIndexOf("us-gaap"), `${profile.id}/${i.id}`).toBeLessThan(kinds.indexOf("ifrs-full"));
      }
    }
  });

  it("adds the tags only once", () => {
    expect(withIfrs(genericProfile.inputs)).toEqual(genericProfile.inputs);
  });

  it("loads the tag a rule compares against, too", () => {
    expect(conceptsUsedBy(genericProfile).has("ifrs-full:NoncurrentPortionOfNoncurrentBondsIssued")).toBe(true);
  });
});

describe("TSMC (IFRS, Taiwan dollars)", () => {
  const facts = load("tsm");

  it("reads its own currency, not the US dollar convenience column", () => {
    expect(new Set(facts.map((f) => f.unit))).toContain("USD");
    expect(reportingCurrency(facts)).toBe("TWD");
  });

  it("computes fiscal 2024 from IFRS tags", () => {
    const ratios = computeRatios(facts, genericProfile);
    const value = (metric: string) => ratios.find((r) => r.metric === metric && r.fiscalYear === 2024)?.value;
    expect(value("revenue_growth")).toBeCloseTo(0.339, 3);
    expect(value("gross_margin")).toBeCloseTo(0.561, 3);
    expect(value("net_margin")).toBeCloseTo(0.4, 3);
  });

  it("doesn't call its bank loans its long-term debt when the bonds are larger", () => {
    expect(facts.some((f) => f.concept === "ifrs-full:LongtermBorrowings")).toBe(true);
    expect(resolveInput(facts, input("long_term_debt"), 2024, "TWD")).toBeUndefined();
  });
});

describe("Toyota (US GAAP until fiscal 2019, then IFRS)", () => {
  const facts = load("tm");
  const standards = standardsByYear(facts, genericProfile.inputs, "JPY");
  const ratios = computeRatios(facts, genericProfile);
  const ratio = (metric: string, year: number) => ratios.find((r) => r.metric === metric && r.fiscalYear === year);

  it("uses IFRS from the first year re-reported under it", () => {
    expect([standards.get(2018), standards.get(2019), standards.get(2020)]).toEqual(["us-gaap", "ifrs-full", "ifrs-full"]);
  });

  it("measures no growth across the switch, and says why", () => {
    expect(ratio("revenue_growth", 2019)).toMatchObject({
      status: "not_applicable",
      reason: "FY2018 follows US GAAP and FY2019 IFRS, so the two years aren't comparable",
    });
    expect(ratio("revenue_growth", 2020)?.status).toBe("ok");
    expect(ratio("net_margin", 2019)?.status).toBe("ok"); // one year only, so fine
  });

  it("never mixes the standards inside one metric, table column or passage", () => {
    for (const r of ratios) expect(new Set(Object.values(r.inputs.values).map((v) => v.tag.split(":")[0])).size).toBeLessThanOrEqual(1);
    const table = buildInputTable(facts, genericProfile, [2019], new Footnotes(), "JPY");
    expect(table.flatMap((row) => row.tags).every((t) => t.startsWith("ifrs-full:"))).toBe(true);
    const passages = buildXbrlPassages(facts, genericProfile, [2018], "Toyota", "JPY");
    expect(passages.length).toBeGreaterThan(5);
    expect(passages.every((p) => p.content.includes("us-gaap:"))).toBe(true);
  });
});

describe("the same tag in both years (IFRS)", () => {
  const revenue = input("revenue");
  const contracts = "ifrs-full:RevenueFromContractsWithCustomers";

  it("isn't comparable when each year only has a different tag (TotalEnergies 2018)", () => {
    const facts = [fact("ifrs-full:Revenue", 2017, 149), fact(contracts, 2018, 209)];
    expect(resolvePair(facts, revenue, 2018, "USD", "ifrs-full")).toEqual({ kind: "different_tags" });
    const growth = computeRatios(facts, genericProfile).find((r) => r.metric === "revenue_growth" && r.fiscalYear === 2018);
    expect(growth?.reason).toMatch(/^Revenue is reported under different XBRL tags in FY2017 and FY2018/);
  });

  it("uses a tag both years have, whichever year it was first choice in", () => {
    const priorHasBoth = [fact("ifrs-full:Revenue", 2017, 100), fact(contracts, 2017, 90), fact(contracts, 2018, 99)];
    expect(resolvePair(priorHasBoth, revenue, 2018, "USD", "ifrs-full")).toMatchObject({ current: { value: 99 }, prior: { value: 90 } });
    const currentHasBoth = [fact(contracts, 2017, 90), fact("ifrs-full:Revenue", 2018, 110), fact(contracts, 2018, 99)];
    expect(resolvePair(currentHasBoth, revenue, 2018, "USD", "ifrs-full")).toMatchObject({ current: { value: 99 }, prior: { value: 90 } });
  });

  it("leaves US GAAP tag changes as they were", () => {
    const facts = [fact("us-gaap:SalesRevenueNet", 2017, 100), fact("us-gaap:Revenues", 2018, 110)];
    expect(resolvePair(facts, revenue, 2018, "USD", "us-gaap")).toMatchObject({ kind: "ok", current: { value: 110 }, prior: { value: 100 } });
  });

  it("raises no receivables flag from a change of tag (AstraZeneca 2020, reversed)", () => {
    const at = { periodStart: null };
    const facts = [
      fact("ifrs-full:Revenue", 2019, 100),
      fact("ifrs-full:Revenue", 2020, 100),
      fact("ifrs-full:CurrentTradeReceivables", 2019, 20, at),
      fact("ifrs-full:TradeAndOtherCurrentReceivables", 2020, 40, at),
    ];
    expect(evaluateRedFlags(facts, genericProfile, computeRatios(facts, genericProfile))).toEqual([]);
    const real = facts.map((f) => (f.fiscalYear === 2019 && f.periodStart === null ? { ...f, concept: "ifrs-full:TradeAndOtherCurrentReceivables" } : f));
    expect(evaluateRedFlags(real, genericProfile, computeRatios(real, genericProfile)).map((f) => f.rule)).toEqual(["receivables_outpace_sales"]);
  });
});

describe("an insurer that tags only its fee income as revenue (Manulife 2024)", () => {
  const cad = (name: string, value: number): Fact => ({
    concept: `ifrs-full:${name}`, unit: "CAD", periodStart: "2024-01-01", periodEnd: "2024-12-31", fiscalYear: 2024, value,
  });
  const margin = (facts: Fact[]) => computeRatios(facts, financialProfile).find((r) => r.metric === "net_margin" && r.fiscalYear === 2024);
  const income = cad("ProfitLossAttributableToOwnersOfParent", 5_385);

  it("has no revenue rather than a wrong one", () => {
    const fees = [income, cad("Revenue", 7_588), cad("RevenueFromContractsWithCustomers", 7_588), cad("InsuranceRevenue", 26_592)];
    expect(margin(fees)).toMatchObject({ value: null });
  });
  it("still reads a total that includes the insurance revenue (Sun Life)", () => {
    expect(margin([income, cad("Revenue", 38_796), cad("InsuranceRevenue", 22_000)])).toMatchObject({ status: "ok" });
  });
});
