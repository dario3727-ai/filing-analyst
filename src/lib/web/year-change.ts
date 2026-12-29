/**
 * How much a key financial changed from the year before, in percent
 * (decisions 2026-12-29). Follows the ratio engine's rules, so a change here
 * never disagrees with a growth ratio: both years under one accounting
 * standard, comparable XBRL tags, and per-share figures adjusted for a stock
 * split. No answer (null) rather than a misleading one. Pure.
 */
import { DILUTED_SHARES, TOTAL_ASSETS } from "../../metrics/engine.ts";
import { resolveInput, resolvePair, type Fact } from "../../metrics/resolve.ts";
import { classifyShareChange, describeSplit } from "../../metrics/splits.ts";
import type { Standard } from "../../metrics/standard.ts";
import type { InputDef } from "../../metrics/types.ts";

export interface YearChange {
  /** 0.25 = up 25%. */
  fraction: number;
  /** The two values compared; `from` is already adjusted for a split. */
  from: number;
  to: number;
  /** "10-for-1" when the year before was adjusted for one. */
  split?: string;
}

export function yearChange(
  facts: readonly Fact[],
  input: InputDef,
  year: number,
  currency: string,
  standards: ReadonlyMap<number, Standard>,
): YearChange | null {
  const standard = standards.get(year);
  if (standard !== standards.get(year - 1)) return null;
  const pair = resolvePair(facts, input, year, currency, standard);
  if (pair.kind !== "ok") return null;

  let from = pair.prior.value;
  let split: string | undefined;
  if (input.unit !== "USD") {
    const value = (i: InputDef, y: number) => resolveInput(facts, i, y, currency, standard)?.value;
    const [before, after] = [value(DILUTED_SHARES, year - 1), value(DILUTED_SHARES, year)];
    // Without share counts a split can't be checked: used as reported, like the ratios.
    if (before !== undefined && after !== undefined) {
      const shares = classifyShareChange(before, after, value(TOTAL_ASSETS, year - 1), value(TOTAL_ASSETS, year));
      if (shares.kind === "unclear") return null;
      if (shares.kind === "split") {
        from = input.unit === "USD/shares" ? from / shares.factor : from * shares.factor;
        split = describeSplit(shares.factor);
      }
    }
  }
  // From zero or a loss, a percentage has no meaning.
  if (from <= 0) return null;
  const to = pair.current.value;
  return { fraction: to / from - 1, from, to, ...(split === undefined ? {} : { split }) };
}

/** 0.0453 → up "4.5%", -0.2 → down "20.0%", 11.5 → up "1,150%"; "same" when it rounds to nothing. */
export function describeChange(fraction: number): { direction: "up" | "down" | "same"; text: string } {
  const percent = Math.abs(fraction) * 100;
  const digits = percent >= 999.95 ? 0 : 1;
  const text = `${percent.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
  return { direction: text === "0.0%" ? "same" : fraction > 0 ? "up" : "down", text };
}
