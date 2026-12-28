/**
 * Which two years "Changes made to Item 1A, Risk Factors" compares
 * (decisions 2026-12-27). Always back to back: each pair is one stored
 * comparison. The page loads only the chosen one. Pure.
 */
import { itemNumber } from "../filings/items.ts";

export interface YearPair {
  from: number;
  to: number;
}

/** [2023, 2024, 2025] → FY2024 → FY2025, then FY2023 → FY2024: newest first. */
export function yearPairs(years: readonly number[]): YearPair[] {
  const have = new Set(years);
  return [...have]
    .filter((y) => have.has(y - 1))
    .sort((a, b) => b - a)
    .map((to) => ({ from: to - 1, to }));
}

/** ?changes=2024 → the pair ending in 2024; the newest pair for anything else. */
export function choosePair(years: readonly number[], param: unknown): YearPair | null {
  const pairs = yearPairs(years);
  return pairs.find((p) => String(p.to) === param) ?? pairs[0] ?? null;
}

/** The page's address with the pair recorded; the newest one, the default, is left out. */
export function urlWithPair(href: string, to: number, newest: number): string {
  const url = new URL(href);
  url.searchParams.set("tab", "text");
  if (to === newest) url.searchParams.delete("changes");
  else url.searchParams.set("changes", String(to));
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The section's title, with the item number a reader finds in that form (a 20-F's risk factors are Item 3.D). */
export function changesTitle(forms: readonly string[]): string {
  const items = [...new Set(forms.map((f) => itemNumber("1A", f)))];
  return items.length === 1 ? `Changes made to Item ${items[0]}, Risk Factors` : "Changes made to Risk Factors";
}
