/**
 * Picks the value of a profile input for one fiscal year from a company's
 * facts: the first tag in the input's list that has a matching fact
 * (right unit, right period kind, that fiscal year). Records which tag was
 * used and any note on it, so every ratio can show where its numbers came from.
 */
import { inCurrency } from "./currency.ts";
import type { Standard } from "./standard.ts";
import type { InputDef } from "./types.ts";

/** The subset of a financial_facts row the resolver needs. */
export interface Fact {
  concept: string;
  unit: string;
  periodStart: string | null;
  periodEnd: string;
  fiscalYear: number;
  value: number;
}

export interface ResolvedValue {
  value: number;
  tag: string;
  /** null for point-in-time values. */
  periodStart: string | null;
  periodEnd: string;
  note?: string;
}

/**
 * `currency`: the company's reporting currency (currency.ts); the profile's "USD" means that currency.
 * `standard`: only tags of this accounting standard (standard.ts); any when absent.
 */
export function resolveInput(
  facts: readonly Fact[],
  input: InputDef,
  fiscalYear: number,
  currency = "USD",
  standard?: Standard,
): ResolvedValue | undefined {
  const unit = inCurrency(input.unit, currency);
  const find = (tag: string): Fact | undefined => {
    const matches = facts.filter(
      (f) =>
        f.concept === tag &&
        f.unit === unit &&
        f.fiscalYear === fiscalYear &&
        (input.kind === "duration" ? f.periodStart !== null : f.periodStart === null),
    );
    // Normally one match; if two dates share a fiscal-year label, take the later one.
    return matches.length === 0 ? undefined : matches.reduce((a, b) => (b.periodEnd > a.periodEnd ? b : a));
  };
  for (const option of input.tags) {
    if (standard && !option.tag.startsWith(`${standard}:`)) continue;
    const best = find(option.tag);
    if (!best) continue;
    if (option.mustCover && (find(option.mustCover)?.value ?? 0) > best.value) continue;
    return {
      value: best.value,
      tag: option.tag,
      periodStart: best.periodStart,
      periodEnd: best.periodEnd,
      ...(option.note === undefined ? {} : { note: option.note }),
    };
  }
  return undefined;
}

export type YearPair =
  | { kind: "ok"; current: ResolvedValue; prior: ResolvedValue }
  /** The two years only have different tags, which can mean different things. */
  | { kind: "different_tags" }
  | { kind: "missing" };

/**
 * An input for a year and the year before, for metrics that compare them.
 * IFRS filers reuse broad tags loosely: TotalEnergies' revenue went from
 * "Revenue" ($149B, after excise taxes) to "RevenueFromContractsWithCustomers"
 * ($209B, before them), which would read as 40% growth. So under IFRS both
 * years must come from one tag. US GAAP tag lists were checked for equal
 * values across a change (retail.ts), so they are used as they are.
 */
export function resolvePair(facts: readonly Fact[], input: InputDef, fiscalYear: number, currency = "USD", standard?: Standard): YearPair {
  const current = resolveInput(facts, input, fiscalYear, currency, standard);
  const prior = resolveInput(facts, input, fiscalYear - 1, currency, standard);
  if (!current || !prior) return { kind: "missing" };
  if (standard !== "ifrs-full" || current.tag === prior.tag) return { kind: "ok", current, prior };
  const withTag = (tag: string, year: number) =>
    resolveInput(facts, { ...input, tags: input.tags.filter((t) => t.tag === tag) }, year, currency, standard);
  const priorSame = withTag(current.tag, fiscalYear - 1);
  if (priorSame) return { kind: "ok", current, prior: priorSame };
  const currentSame = withTag(prior.tag, fiscalYear);
  return currentSame ? { kind: "ok", current: currentSame, prior } : { kind: "different_tags" };
}
