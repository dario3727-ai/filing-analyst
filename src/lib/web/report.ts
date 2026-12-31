/**
 * Turns stored rows (facts, ratios, red flags) into the tables the results
 * page shows: one row per input or metric, one column per fiscal year.
 * Pure: the page fetches rows, these functions arrange them.
 */
import { inCurrency } from "../../metrics/currency.ts";
import { resolveInput, type Fact, type ResolvedValue } from "../../metrics/resolve.ts";
import { standardsByYear } from "../../metrics/standard.ts";
import type { MetricUnit, SectorProfile } from "../../metrics/types.ts";
import { formatMetric } from "./format.ts";
import { yearChange, type YearChange } from "./year-change.ts";

export interface RatioRow {
  fiscal_year: number;
  metric: string;
  status: string;
  value: number | null;
  reason: string | null;
  /** jsonb `{ values, notes }` written by the ratio engine. */
  inputs: unknown;
}

export interface RedFlagRow {
  fiscal_year: number;
  rule: string;
  detail: string;
  evidence: unknown;
}

/** Numbered notes shown under a table; the same text always gets the same number. */
export class Footnotes {
  private readonly numbers = new Map<string, number>();
  add(text: string): number {
    const existing = this.numbers.get(text);
    if (existing !== undefined) return existing;
    const n = this.numbers.size + 1;
    this.numbers.set(text, n);
    return n;
  }
  list(): { n: number; text: string }[] {
    return [...this.numbers].map(([text, n]) => ({ n, text }));
  }
}

export interface InputTableRow {
  id: string;
  label: string;
  unit: string;
  /** One per year, in column order; undefined = no fact for that year. */
  cells: (ResolvedValue | undefined)[];
  /** One per year: the change from the year before; null when it can't be measured. */
  changes: (YearChange | null)[];
  /** Distinct XBRL tags used across the years shown. */
  tags: string[];
  footnotes: number[];
}

/** Key financials: each profile input resolved for each year, with the tag used. */
export function buildInputTable(
  facts: readonly Fact[],
  profile: SectorProfile,
  years: readonly number[],
  notes: Footnotes,
  /** Reporting currency (metrics/currency.ts). */
  currency = "USD",
): InputTableRow[] {
  const standards = standardsByYear(facts, profile.inputs, currency);
  return profile.inputs.map((input) => {
    const cells = years.map((y) => resolveInput(facts, input, y, currency, standards.get(y)));
    const present = cells.filter((c): c is ResolvedValue => c !== undefined);
    const footnotes = [...new Set(present.flatMap((c) => (c.note ? [notes.add(c.note)] : [])))];
    return {
      id: input.id,
      label: input.label,
      unit: inCurrency(input.unit, currency),
      cells,
      changes: years.map((y) => yearChange(facts, input, y, currency, standards)),
      tags: [...new Set(present.map((c) => c.tag))],
      footnotes,
    };
  });
}

/** The rows with a figure in at least one year, and the labels of those with none in any. */
export function splitUnreported(rows: readonly InputTableRow[]): { reported: InputTableRow[]; unreported: string[] } {
  const has = (r: InputTableRow) => r.cells.some((c) => c !== undefined);
  return { reported: rows.filter(has), unreported: rows.filter((r) => !has(r)).map((r) => r.label) };
}

/** Labels inside a sentence: "dividends paid, inventory, or R&D expenses". */
export function labelsInSentence(labels: readonly string[]): string {
  // Only a capitalized word is lowered; "SG&A" and "R&D" stay as they are.
  const lowered = labels.map((l) => (/^[A-Z][a-z]/.test(l) ? l[0]!.toLowerCase() + l.slice(1) : l));
  return new Intl.ListFormat("en", { type: "disjunction" }).format(lowered);
}

export interface RatioCell {
  /** "24.5%", "n/a", or "—" when no row exists for that year. */
  text: string;
  /** The stored number, for the trend line; null when there is none. */
  value: number | null;
  notApplicable: boolean;
  footnotes: number[];
}

export interface RatioTableRow {
  id: string;
  label: string;
  description: string;
  cells: RatioCell[];
}

/** `inputs.notes` from the jsonb column, ignoring anything malformed. */
export function readNotes(inputs: unknown): string[] {
  if (typeof inputs !== "object" || inputs === null || !("notes" in inputs)) return [];
  const notes = (inputs as { notes: unknown }).notes;
  return Array.isArray(notes) ? notes.filter((n): n is string => typeof n === "string") : [];
}

/** Ratios: profile metrics in profile order; reasons and notes become footnotes. */
export function buildRatioTable(
  ratios: readonly RatioRow[],
  profile: SectorProfile,
  years: readonly number[],
  notes: Footnotes,
): RatioTableRow[] {
  const byKey = new Map(ratios.map((r) => [`${r.metric}@${r.fiscal_year}`, r]));
  const known = new Set(profile.metrics.map((m) => m.id));
  const metrics: { id: string; label: string; description: string; unit: MetricUnit | undefined }[] = [
    ...profile.metrics.map((m) => ({ id: m.id, label: m.label, description: m.description, unit: m.unit })),
    // A stored metric the profile no longer defines: still shown, unformatted.
    ...[...new Set(ratios.map((r) => r.metric))]
      .filter((id) => !known.has(id))
      .map((id) => ({ id, label: id, description: "Not in the current profile.", unit: undefined })),
  ];
  return metrics.map((m) => ({
    id: m.id,
    label: m.label,
    description: m.description,
    cells: years.map((y): RatioCell => {
      const row = byKey.get(`${m.id}@${y}`);
      if (!row) return { text: "—", value: null, notApplicable: false, footnotes: [] };
      const footnotes = readNotes(row.inputs).map((n) => notes.add(n));
      if (row.status !== "ok" || row.value === null) {
        return { text: "n/a", value: null, notApplicable: true, footnotes: [notes.add(row.reason ?? "No reason recorded."), ...footnotes] };
      }
      const value = Number(row.value);
      return { text: m.unit ? formatMetric(value, m.unit) : String(value), value, notApplicable: false, footnotes };
    }),
  }));
}

export interface RedFlagView {
  fiscalYear: number;
  rule: string;
  label: string;
  detail: string;
  threshold: string;
}

/** Fired flags, newest year first, labeled from the profile's rule definitions. */
export function describeRedFlags(rows: readonly RedFlagRow[], profile: SectorProfile): RedFlagView[] {
  const rules = new Map(profile.redFlags.map((r) => [r.id, r]));
  return [...rows]
    .sort((a, b) => b.fiscal_year - a.fiscal_year || a.rule.localeCompare(b.rule))
    .map((row) => {
      const rule = rules.get(row.rule);
      return {
        fiscalYear: row.fiscal_year,
        rule: row.rule,
        label: rule?.label ?? row.rule,
        detail: row.detail,
        threshold: rule?.threshold ?? "Rule not in the current profile.",
      };
    });
}

export interface RedFlagGroup {
  rule: string;
  label: string;
  threshold: string;
  /** The years it fired, newest first. */
  years: { fiscalYear: number; detail: string }[];
}

/** One entry per rule instead of one per year; rules that fired most recently come first. */
export function groupRedFlags(flags: readonly RedFlagView[]): RedFlagGroup[] {
  const groups = new Map<string, RedFlagGroup>();
  // describeRedFlags sorts newest year first, so both the groups and their years stay in that order.
  for (const f of flags) {
    const group = groups.get(f.rule) ?? { rule: f.rule, label: f.label, threshold: f.threshold, years: [] };
    group.years.push({ fiscalYear: f.fiscalYear, detail: f.detail });
    groups.set(f.rule, group);
  }
  return [...groups.values()];
}

/** Every XBRL concept any profile input could use, to mark facts the app already reads. */
export function profileTags(profile: SectorProfile): Set<string> {
  return new Set(profile.inputs.flatMap((i) => i.tags.map((t) => t.tag)));
}
