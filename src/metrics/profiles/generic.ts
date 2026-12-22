/**
 * Generic profile (phase 1, decisions 2026-12-18): for every company that
 * isn't a retailer. Only metrics that mean the same thing in most industries.
 * Sector-specific ones (a bank's net interest margin, an insurer's combined
 * ratio, a REIT's FFO) need their own profiles later; until then those
 * companies get this profile plus a caveat (sector.ts).
 *
 * Tag orders: retail's lists where they fit (the same us-gaap tags), checked
 * against seven varied companies' XBRL, fiscal 2019–2025: Apple, Microsoft,
 * J&J, Exxon, Caterpillar, NextEra and JPMorgan. What that showed:
 *  - J&J and Exxon report no operating income line, Exxon and NextEra no cost
 *    of sales: those metrics are "not applicable", never estimated from
 *    other lines.
 *  - J&J and Caterpillar report equity only including noncontrolling
 *    interests, so that tag is a fallback with a note.
 *  - Interest expense is reported too unevenly to build a metric on.
 *  - JPMorgan has no current assets, receivables or capex, and a bank's
 *    operating cash flow moves with lending and deposits: financial
 *    companies get the reduced profile in financial.ts.
 * Red-flag thresholds: calibrated on those companies plus Adobe, fiscal
 * 2012–2025 (98 non-bank company-years): each rule fires in at most about
 * 1 year in 10, on real events (Microsoft's Nokia year, Adobe's move to the
 * cloud, Caterpillar's downturns, J&J's Kenvue gain).
 *
 * Formulas shared with retail are reused (same function, so tested once);
 * descriptions are rewritten where retail's mention stores.
 */
import type { InputDef, MetricDef, RedFlagRule, SectorProfile } from "../types.ts";
import { withIfrs } from "./ifrs.ts";
import { retailProfile } from "./retail.ts";
import { divide, get, pct, pts, share, usGaap } from "./shared.ts";

function retailInput(id: string): InputDef {
  const input = retailProfile.inputs.find((i) => i.id === id);
  if (!input) throw new Error(`Retail profile has no input "${id}"`);
  return input;
}

function retailMetric(id: string, description?: string): MetricDef {
  const metric = retailProfile.metrics.find((m) => m.id === id);
  if (!metric) throw new Error(`Retail profile has no metric "${id}"`);
  return description ? { ...metric, description } : metric;
}

const inputs: readonly InputDef[] = [
  retailInput("revenue"),
  retailInput("cost_of_sales"),
  retailInput("sga"),
  {
    id: "research_and_development",
    displayOnly: true,
    label: "R&D expenses",
    kind: "duration",
    unit: "USD",
    tags: [
      usGaap("ResearchAndDevelopmentExpense"),
      usGaap("ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost"), // J&J
      usGaap("ResearchAndDevelopmentExpenseSoftwareExcludingAcquiredInProcessCost"), // Adobe
    ],
  },
  retailInput("operating_income"),
  retailInput("net_income"),
  retailInput("eps_diluted"),
  retailInput("operating_cash_flow"),
  retailInput("capex"),
  retailInput("buybacks"),
  retailInput("dividends"),
  {
    id: "cash",
    displayOnly: true,
    label: "Cash and equivalents",
    kind: "instant",
    unit: "USD",
    tags: [
      usGaap("CashAndCashEquivalentsAtCarryingValue"),
      usGaap("CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents", "Cash includes restricted cash"),
    ],
  },
  retailInput("inventory"),
  retailInput("receivables"),
  retailInput("current_assets"),
  retailInput("current_liabilities"),
  retailInput("total_assets"),
  { id: "total_liabilities", label: "Total liabilities", kind: "instant", unit: "USD", tags: [usGaap("Liabilities")] },
  {
    id: "equity",
    label: "Shareholders' equity",
    kind: "instant",
    unit: "USD",
    tags: [
      usGaap("StockholdersEquity"),
      usGaap(
        "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
        "Equity includes noncontrolling interests",
      ),
    ],
  },
  { ...retailInput("long_term_debt"), displayOnly: false },
];

const metrics: readonly MetricDef[] = [
  retailMetric("revenue_growth"),
  retailMetric(
    "gross_margin",
    "Share of revenue left after the direct cost of what was sold: (revenue − cost of sales) ÷ revenue.",
  ),
  retailMetric("operating_margin"),
  retailMetric("net_margin"),
  retailMetric(
    "free_cash_flow_margin",
    "(Operating cash flow − capital expenditures) ÷ revenue: cash left after investing in the business.",
  ),
  retailMetric("cash_conversion"),
  retailMetric("eps_diluted_growth"),
  retailMetric("return_on_assets"),
  {
    id: "return_on_equity",
    label: "Return on equity",
    description:
      "Net income ÷ average shareholders' equity: profit earned on the owners' money. Not meaningful when equity is negative (often after large buybacks).",
    unit: "fraction",
    requires: [
      { input: "net_income", year: "current" },
      { input: "equity", year: "current" },
      { input: "equity", year: "prior" },
    ],
    compute: (v) => divide(get(v, "net_income"), (get(v, "equity") + get(v, "equity@prior")) / 2, "Average equity"),
  },
  retailMetric(
    "current_ratio",
    "Current assets ÷ current liabilities: ability to cover bills due within a year. Below 1 isn't always a problem for companies paid quickly by customers.",
  ),
  {
    id: "liabilities_to_assets",
    label: "Liabilities to assets",
    description: "Total liabilities ÷ total assets: the share of what the company owns that is funded by what it owes.",
    unit: "fraction",
    requires: [
      { input: "total_liabilities", year: "current" },
      { input: "total_assets", year: "current" },
    ],
    compute: (v) => divide(get(v, "total_liabilities"), get(v, "total_assets"), "Total assets"),
  },
  {
    id: "debt_to_equity",
    label: "Long-term debt to equity",
    description: "Long-term debt ÷ shareholders' equity: how much the company borrows for each dollar the owners have in.",
    unit: "ratio",
    requires: [
      { input: "long_term_debt", year: "current" },
      { input: "equity", year: "current" },
    ],
    compute: (v) => divide(get(v, "long_term_debt"), get(v, "equity"), "Equity"),
  },
  {
    id: "days_sales_outstanding",
    label: "Days sales outstanding",
    description: "365 × average receivables ÷ revenue: roughly how many days customers take to pay.",
    unit: "days",
    requires: [
      { input: "receivables", year: "current" },
      { input: "receivables", year: "prior" },
      { input: "revenue", year: "current" },
    ],
    compute: (v) =>
      divide((365 * (get(v, "receivables") + get(v, "receivables@prior"))) / 2, get(v, "revenue"), "Revenue"),
  },
  retailMetric("receivables_growth_vs_revenue"),
  retailMetric(
    "inventory_turnover",
    "Cost of sales ÷ average inventory: how many times a year the company sells through its stock. Only for companies that hold inventory.",
  ),
];

/** Thresholds as named constants so the docs and tests can refer to them. */
export const GENERIC_THRESHOLDS = {
  receivablesGapPoints: 0.2,
  inventoryGapPoints: 0.15,
  /** Receivables or inventory below this share of revenue are too small for their growth to mean much. */
  materialShareOfRevenue: 0.05,
  grossMarginDropPoints: 0.03,
  operatingMarginDropPoints: 0.03,
  cashConversionMin: 0.8,
} as const;

/**
 * "X growing faster than revenue": shared by the receivables and inventory
 * rules. Skipped when X is a small share of revenue (Apple's inventory is
 * under 2%), where a big percentage change is a small amount of money.
 */
function outpacesRevenue(input: "receivables" | "inventory", label: string, gapPoints: number) {
  return (v: Readonly<Record<string, number>>) => {
    const prior = get(v, `${input}@prior`);
    if (prior <= 0) return { fired: false as const };
    if (get(v, input) < GENERIC_THRESHOLDS.materialShareOfRevenue * get(v, "revenue")) return { fired: false as const };
    const own = get(v, input) / prior - 1;
    const revenue = get(v, "revenue_growth");
    const gap = own - revenue;
    if (gap <= gapPoints) return { fired: false as const };
    return {
      fired: true as const,
      detail: `${label} ${pct(own)} vs revenue ${pct(revenue)} (${pts(gap)})`,
      evidence: { [`${input}_growth`]: own, revenue_growth: revenue, gap },
    };
  };
}

function marginDrop(metric: "gross_margin" | "operating_margin", label: string, dropPoints: number) {
  return (v: Readonly<Record<string, number>>) => {
    const now = get(v, metric);
    const before = get(v, `${metric}@prior`);
    const change = now - before;
    if (change >= -dropPoints) return { fired: false as const };
    return {
      fired: true as const,
      detail: `${label} ${share(now)} vs ${share(before)} the year before (${pts(change)})`,
      evidence: { [metric]: now, [`${metric}_prior`]: before, change },
    };
  };
}

const t = GENERIC_THRESHOLDS;

const redFlags: readonly RedFlagRule[] = [
  {
    id: "profit_without_cash",
    label: "Profit but no operating cash",
    description:
      "The company reported a profit while its operations used cash. Profit that never turns into cash can mean aggressive revenue recognition or money tied up in receivables and inventory.",
    threshold: "net income above 0 and operating cash flow below 0",
    requires: [
      { input: "net_income", year: "current" },
      { input: "operating_cash_flow", year: "current" },
    ],
    check: (v) => {
      const ni = get(v, "net_income");
      const ocf = get(v, "operating_cash_flow");
      if (!(ni > 0 && ocf < 0)) return { fired: false };
      return {
        fired: true,
        detail: `Net income was positive but operating cash flow was negative`,
        evidence: { net_income: ni, operating_cash_flow: ocf },
      };
    },
  },
  {
    id: "weak_cash_conversion",
    label: "Profit not turning into cash",
    description:
      "Operating cash flow was well below net income. Most companies sit above 1 because depreciation is a non-cash cost; one-time gains can also cause this, so read the cash-flow statement.",
    threshold: `operating cash flow ÷ net income below ${t.cashConversionMin.toFixed(1)}`,
    requires: [{ metric: "cash_conversion", year: "current" }],
    check: (v) => {
      const cc = get(v, "cash_conversion");
      if (cc >= t.cashConversionMin) return { fired: false };
      return { fired: true, detail: `Operating cash flow was ${cc.toFixed(2)}× net income`, evidence: { cash_conversion: cc } };
    },
  },
  {
    id: "receivables_outpace_sales",
    label: "Receivables growing faster than sales",
    description:
      "Customers owe much more relative to sales than a year before: looser credit terms, collection problems, or revenue booked before it's paid for.",
    threshold: `receivables growth − revenue growth > ${t.receivablesGapPoints * 100} points, receivables at least ${t.materialShareOfRevenue * 100}% of revenue`,
    requires: [
      { input: "receivables", year: "current" },
      { input: "receivables", year: "prior" },
      { input: "revenue", year: "current" },
      { metric: "revenue_growth", year: "current" },
    ],
    check: outpacesRevenue("receivables", "Receivables", t.receivablesGapPoints),
  },
  {
    id: "inventory_outpaces_sales",
    label: "Inventory growing faster than sales",
    description:
      "Unsold goods are piling up faster than sales are growing, which often leads to write-downs or discounts later. Only for companies that hold inventory.",
    threshold: `inventory growth − revenue growth > ${t.inventoryGapPoints * 100} points, inventory at least ${t.materialShareOfRevenue * 100}% of revenue`,
    requires: [
      { input: "inventory", year: "current" },
      { input: "inventory", year: "prior" },
      { input: "revenue", year: "current" },
      { metric: "revenue_growth", year: "current" },
    ],
    check: outpacesRevenue("inventory", "Inventory", t.inventoryGapPoints),
  },
  {
    id: "gross_margin_drop",
    label: "Gross margin fell sharply",
    description: `The share of revenue left after direct costs fell by more than ${t.grossMarginDropPoints * 100} points: lower prices, higher costs or a shift to lower-margin products.`,
    threshold: `gross margin down more than ${t.grossMarginDropPoints * 100} points from the prior year`,
    requires: [
      { metric: "gross_margin", year: "current" },
      { metric: "gross_margin", year: "prior" },
    ],
    check: marginDrop("gross_margin", "Gross margin", t.grossMarginDropPoints),
  },
  {
    id: "operating_margin_drop",
    label: "Operating margin fell sharply",
    description: `Profit from running the business fell by more than ${t.operatingMarginDropPoints * 100} points of revenue: costs grew faster than sales, or margins fell.`,
    threshold: `operating margin down more than ${t.operatingMarginDropPoints * 100} points from the prior year`,
    requires: [
      { metric: "operating_margin", year: "current" },
      { metric: "operating_margin", year: "prior" },
    ],
    check: marginDrop("operating_margin", "Operating margin", t.operatingMarginDropPoints),
  },
  {
    id: "negative_free_cash_flow",
    label: "Negative free cash flow",
    description: "Operating cash flow didn't cover capital spending, so the gap was funded from cash or borrowing.",
    threshold: "free-cash-flow margin below 0",
    requires: [{ metric: "free_cash_flow_margin", year: "current" }],
    check: (v) => {
      const fcf = get(v, "free_cash_flow_margin");
      if (fcf >= 0) return { fired: false };
      return { fired: true, detail: `Free cash flow ${pct(fcf)} of revenue`, evidence: { free_cash_flow_margin: fcf } };
    },
  },
];

export const genericProfile: SectorProfile = {
  id: "generic",
  label: "Generic",
  inputs: withIfrs(inputs),
  metrics,
  redFlags,
};
