/**
 * How a cited source from Ask the filings is labelled (decisions 2026-11-24).
 * Shared by the answer's source buttons and the site-wide report panel. Pure.
 */
import { itemNumber } from "../filings/items.ts";
import { pagesLabel } from "../filings/pages.ts";
import type { AskSource } from "../qa/ask.ts";

/** Reported XBRL figures are sources too (qa/xbrl-passages.ts): there's no spot in a 10-K to open. */
export const isXbrl = (s: Pick<AskSource, "item">): boolean => s.item === "XBRL";

export function sourceLabel(s: Pick<AskSource, "item" | "fiscalYear" | "heading" | "pageStart" | "pageEnd" | "form">): string {
  if (isXbrl(s)) return `FY${s.fiscalYear} reported financial data (XBRL) · ${s.heading ?? "figure"}`;
  const form = s.form ?? "10-K";
  const pages = pagesLabel(s.pageStart, s.pageEnd);
  return `FY${s.fiscalYear} ${form} · Item ${itemNumber(s.item, form)}${s.heading ? ` · ${s.heading}` : ""}${pages ? ` · ${pages}` : ""}`;
}
