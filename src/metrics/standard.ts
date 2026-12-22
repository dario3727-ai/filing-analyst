/**
 * Which accounting standard a company's figures follow in each fiscal year
 * (phase 3, decisions 2026-12-21). US companies use US GAAP; most foreign ones
 * use IFRS; some switched (Toyota). The two count things differently, so one
 * year's figures all come from one standard, and a change from one year to the
 * next is only measured within a standard.
 */
import { resolveInput, type Fact } from "./resolve.ts";
import type { InputDef } from "./types.ts";

export type Standard = "us-gaap" | "ifrs-full";
export const STANDARDS: readonly Standard[] = ["us-gaap", "ifrs-full"];
export const STANDARD_NAMES: Readonly<Record<Standard, string>> = { "us-gaap": "US GAAP", "ifrs-full": "IFRS" };

/**
 * The standard of the company's newest year is used for every year it covers
 * well (at least half as many inputs as the other): a company that switches
 * re-reports the year before under the new standard, which keeps the first
 * new year comparable. Earlier years keep the old standard.
 */
export function standardsByYear(facts: readonly Fact[], inputs: readonly InputDef[], currency: string): Map<number, Standard> {
  const out = new Map<number, Standard>();
  let newest: Standard | undefined;
  const years = [...new Set(facts.map((f) => f.fiscalYear))].sort((a, b) => b - a);
  for (const year of years) {
    const own = facts.filter((f) => f.fiscalYear === year);
    const count = (s: Standard) => inputs.filter((i) => resolveInput(own, i, year, currency, s) !== undefined).length;
    const usGaap = count("us-gaap");
    const ifrs = count("ifrs-full");
    if (usGaap === 0 && ifrs === 0) continue;
    const most: Standard = ifrs > usGaap ? "ifrs-full" : "us-gaap";
    newest ??= most;
    const [mine, other] = newest === "us-gaap" ? [usGaap, ifrs] : [ifrs, usGaap];
    out.set(year, mine > 0 && mine * 2 >= other ? newest : most);
  }
  return out;
}
