import { describe, expect, it } from "vitest";
import { allProfiles, getProfile } from "@/metrics/profiles";
import { financialProfile } from "@/metrics/profiles/financial";
import { GENERIC_THRESHOLDS, genericProfile } from "@/metrics/profiles/generic";
import { retailProfile } from "@/metrics/profiles/retail";
import type { MetricResult, RuleOutcome, SectorProfile } from "@/metrics/types";

const metric = (profile: SectorProfile, id: string) => {
  const m = profile.metrics.find((x) => x.id === id);
  if (!m) throw new Error(`no metric ${id}`);
  return m;
};
const rule = (id: string) => {
  const r = genericProfile.redFlags.find((x) => x.id === id);
  if (!r) throw new Error(`no rule ${id}`);
  return r;
};
const value = (r: MetricResult) => ("value" in r ? r.value : undefined);
const reason = (r: MetricResult) => ("notApplicable" in r ? r.notApplicable : undefined);
const fired = (o: RuleOutcome) => o.fired;

describe.each([
  ["generic", genericProfile],
  ["financial", financialProfile],
])("%s profile structure", (_, profile) => {
  it("uses unique ids, and only inputs it defines", () => {
    const inputIds = profile.inputs.map((i) => i.id);
    expect(new Set(inputIds).size).toBe(inputIds.length);
    expect(new Set(profile.metrics.map((m) => m.id)).size).toBe(profile.metrics.length);
    const known = new Set(inputIds);
    for (const m of profile.metrics) for (const r of m.requires) expect(known.has(r.input), `${m.id} needs ${r.input}`).toBe(true);
    const metrics = new Set(profile.metrics.map((m) => m.id));
    for (const rl of profile.redFlags) {
      for (const r of rl.requires) {
        if ("input" in r) expect(known.has(r.input), `${rl.id} needs ${r.input}`).toBe(true);
        else expect(metrics.has(r.metric), `${rl.id} needs ${r.metric}`).toBe(true);
      }
    }
  });

  it("uses every input not marked display-only", () => {
    const used = new Set([
      ...profile.metrics.flatMap((m) => m.requires.map((r) => r.input)),
      ...profile.redFlags.flatMap((rl) => rl.requires.flatMap((r) => ("input" in r ? [r.input] : []))),
    ]);
    for (const input of profile.inputs) {
      if (input.displayOnly) expect(used.has(input.id), `${input.id} is used; drop displayOnly`).toBe(false);
      else expect(used.has(input.id), `unused input ${input.id}`).toBe(true);
    }
  });

  it("is registered by id", () => {
    expect(getProfile(profile.id)).toBe(profile);
    expect(allProfiles).toContain(profile);
  });
});

describe("generic profile reuses retail where it fits", () => {
  it("shares retail's tag lists and formulas", () => {
    const revenue = (p: SectorProfile) => p.inputs.find((i) => i.id === "revenue");
    expect(revenue(genericProfile)).toBe(revenue(retailProfile));
    expect(metric(genericProfile, "net_margin").compute).toBe(metric(retailProfile, "net_margin").compute);
  });

  it("rewrites descriptions that mention stores", () => {
    for (const m of genericProfile.metrics) expect(m.description, m.id).not.toMatch(/store|retailer/i);
    for (const r of genericProfile.redFlags) expect(r.description, r.id).not.toMatch(/store|retailer/i);
  });

  it("falls back to equity including noncontrolling interests, with a note (J&J, Caterpillar)", () => {
    const equity = genericProfile.inputs.find((i) => i.id === "equity");
    expect(equity?.tags.map((t) => t.tag).filter((t) => t.startsWith("us-gaap:"))).toEqual([
      "us-gaap:StockholdersEquity",
      "us-gaap:StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
    ]);
    expect(equity?.tags[1]?.note).toMatch(/noncontrolling/);
  });
});

describe("generic formulas (easy numbers)", () => {
  it("return on equity uses average equity, and isn't applicable when it's negative", () => {
    const roe = metric(genericProfile, "return_on_equity");
    expect(value(roe.compute({ net_income: 30, equity: 250, "equity@prior": 350 }))).toBeCloseTo(0.1);
    expect(reason(roe.compute({ net_income: 30, equity: -50, "equity@prior": 10 }))).toBe("Average equity is zero or negative");
  });

  it("debt to equity and liabilities to assets", () => {
    expect(value(metric(genericProfile, "debt_to_equity").compute({ long_term_debt: 150, equity: 100 }))).toBeCloseTo(1.5);
    expect(reason(metric(genericProfile, "debt_to_equity").compute({ long_term_debt: 150, equity: -1 }))).toBe(
      "Equity is zero or negative",
    );
    expect(value(metric(genericProfile, "liabilities_to_assets").compute({ total_liabilities: 60, total_assets: 100 }))).toBeCloseTo(
      0.6,
    );
  });

  it("days sales outstanding: 365 × average receivables ÷ revenue", () => {
    const dso = metric(genericProfile, "days_sales_outstanding");
    expect(value(dso.compute({ receivables: 120, "receivables@prior": 80, revenue: 730 }))).toBeCloseTo(50);
  });
});

describe("generic red flags", () => {
  const t = GENERIC_THRESHOLDS;

  it("profit but no operating cash fires only when profit is positive and cash flow negative", () => {
    const r = rule("profit_without_cash");
    expect(fired(r.check({ net_income: 10, operating_cash_flow: -1 }))).toBe(true);
    expect(fired(r.check({ net_income: 10, operating_cash_flow: 0 }))).toBe(false);
    expect(fired(r.check({ net_income: -10, operating_cash_flow: -5 }))).toBe(false);
  });

  it("receivables outpacing sales needs a gap over the threshold and material receivables", () => {
    const r = rule("receivables_outpace_sales");
    // Receivables +30%, revenue +5%: a 25-point gap; receivables are 13% of revenue.
    const base = { receivables: 130, "receivables@prior": 100, revenue: 1000, revenue_growth: 0.05 };
    expect(fired(r.check(base))).toBe(true);
    // The same growth on receivables of only 1.3% of revenue (Apple-like inventory scale) doesn't fire.
    expect(fired(r.check({ ...base, receivables: 13, "receivables@prior": 10 }))).toBe(false);
    // A gap just under the threshold (+30% vs +11%: 19 points) doesn't fire.
    expect(t.receivablesGapPoints).toBe(0.2);
    expect(fired(r.check({ ...base, revenue_growth: 0.11 }))).toBe(false);
  });

  it("inventory outpacing sales reports both growth rates", () => {
    const outcome = rule("inventory_outpaces_sales").check({ inventory: 120, "inventory@prior": 100, revenue: 500, revenue_growth: 0 });
    expect(outcome).toMatchObject({ fired: true, detail: "Inventory +20.0% vs revenue +0.0% (+20.0 pts)" });
  });

  it("margin drops fire beyond the threshold only", () => {
    const r = rule("operating_margin_drop");
    expect(fired(r.check({ operating_margin: 0.2, "operating_margin@prior": 0.2 + t.operatingMarginDropPoints + 0.001 }))).toBe(true);
    expect(fired(r.check({ operating_margin: 0.2, "operating_margin@prior": 0.2 + t.operatingMarginDropPoints }))).toBe(false);
  });

  it("weak cash conversion uses the generic threshold, lower than retail's", () => {
    const r = rule("weak_cash_conversion");
    expect(fired(r.check({ cash_conversion: t.cashConversionMin - 0.01 }))).toBe(true);
    expect(fired(r.check({ cash_conversion: 0.9 }))).toBe(false);
  });
});

describe("financial profile", () => {
  it("keeps only metrics that mean the same for banks and insurers, and no red flags yet", () => {
    expect(financialProfile.metrics.map((m) => m.id)).toEqual([
      "revenue_growth",
      "net_margin",
      "eps_diluted_growth",
      "return_on_assets",
      "return_on_equity",
      "liabilities_to_assets",
    ]);
    expect(financialProfile.redFlags).toEqual([]);
    expect(financialProfile.inputs.some((i) => i.id === "current_assets")).toBe(false);
  });
});
