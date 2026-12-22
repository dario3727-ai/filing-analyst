/**
 * A company's reporting currency (decisions 2026-12-19). Most 10-K filers
 * report in US dollars, but some report in their home currency (Imperial Oil
 * in Canadian dollars). XBRL tags each amount with its currency ("USD",
 * "CAD") and per-share amounts as "CAD/shares".
 * Profiles write money inputs as "USD"; that means "the reporting currency".
 * Ratios are the same in any currency, so nothing is converted: amounts are
 * shown in the currency the company reported.
 */
import type { Fact } from "./resolve.ts";

const CURRENCY = /^[A-Z]{3}$/;

/**
 * The currency most of the company's amounts use in its latest year with any;
 * "USD" when there are none. The latest year decides, so a company that
 * switched currency is read in the one it uses now. Some foreign companies
 * (TSMC, Alibaba) add a US dollar "convenience" column for the newest year
 * only; when two currencies are close in that year, the one with more amounts
 * over all years is the company's own. Others (PDD) add the dollar column for
 * every year, so the counts can tie: then the other currency is the company's
 * own, because a dollar column that only matches it is a conversion.
 */
export function reportingCurrency(facts: readonly Fact[]): string {
  const money = facts.filter((f) => CURRENCY.test(f.unit));
  if (money.length === 0) return "USD";
  const latest = Math.max(...money.map((f) => f.fiscalYear));
  const counts = new Map<string, number>();
  for (const f of money) if (f.fiscalYear === latest) counts.set(f.unit, (counts.get(f.unit) ?? 0) + 1);
  const most = Math.max(...counts.values());
  const close = new Map([...counts].filter(([, n]) => n * 2 >= most).map(([unit]) => [unit, 0]));
  for (const f of money) if (close.has(f.unit)) close.set(f.unit, close.get(f.unit)! + 1);
  // Most amounts wins; a tie goes to the currency that isn't USD, then alphabetical, so the answer never depends on row order.
  return [...close].sort(([a, n], [b, m]) => m - n || Number(a === "USD") - Number(b === "USD") || a.localeCompare(b))[0]![0];
}

/** A profile unit in the reporting currency: "USD/shares" → "CAD/shares". */
export function inCurrency(unit: string, currency: string): string {
  return currency === "USD" ? unit : unit.replace(/^USD(?=$|\/)/, currency);
}
