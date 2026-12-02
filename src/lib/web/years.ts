/**
 * Which fiscal years the results page shows (decisions 2026-12-01). Pure.
 *
 * Numbers and text are separate:
 *  - Numbers (XBRL) show the latest 3 fiscal years by default; the reader
 *    can widen to 10 or narrow to 1. All XBRL years are stored already.
 *  - Text (Ask the filings, What changed) covers the latest 2 downloaded
 *    10-Ks by default; the reader can add the next prior year, but only
 *    one that's downloaded and keeps the years unbroken (a gap would mean
 *    a comparison across a missing year).
 */

export interface YearRange {
  from: number;
  to: number;
}

export const DEFAULT_NUMBER_YEARS = 3;
export const MAX_NUMBER_YEARS = 10;
export const DEFAULT_TEXT_YEARS = 2;

/** The latest unbroken run of years: [2020, 2021, 2023, 2024] → [2023, 2024]. */
export function selectableYears(downloaded: readonly number[]): number[] {
  const years = [...new Set(downloaded.filter(Number.isInteger))].sort((a, b) => a - b);
  const newest = years.at(-1);
  if (newest === undefined) return [];
  const run = [newest];
  for (let i = years.length - 2; i >= 0; i--) {
    const year = years[i];
    if (year === undefined || year !== run[0]! - 1) break;
    run.unshift(year);
  }
  return run;
}

/**
 * The fiscal years the numbers tables can show, oldest first: up to the
 * latest 10 ending at the newest year with XBRL facts, never before the first.
 */
export function numberYears(factYears: { first: number; last: number } | null): number[] {
  if (!factYears) return [];
  const from = Math.max(factYears.first, factYears.last - MAX_NUMBER_YEARS + 1);
  return yearsInRange({ from, to: factYears.last });
}

/** "5" → 5 within [min, max]; anything else (missing, "abc", "2.5", an array) → the fallback, also kept within. */
export function parseCount(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "string" && /^\d{1,3}$/.test(value) ? Number(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

/** How many number years to show first, from ?years=; at most what's available. */
export function initialNumberCount(value: unknown, available: number): number {
  if (available === 0) return 0;
  return parseCount(value, DEFAULT_NUMBER_YEARS, 1, Math.min(MAX_NUMBER_YEARS, available));
}

/**
 * The text years, oldest first: the latest N of the downloaded unbroken run,
 * N from ?textYears= (default 2), never fewer than 2 (or all there is).
 */
export function textYears(selectable: readonly number[], requested: unknown): number[] {
  if (selectable.length === 0) return [];
  const min = Math.min(DEFAULT_TEXT_YEARS, selectable.length);
  const n = parseCount(requested, DEFAULT_TEXT_YEARS, min, selectable.length);
  return selectable.slice(-n);
}

/** The year the "add" button offers: the one just before the oldest text year, if downloaded in the run. */
export function nextPriorYear(selectable: readonly number[], shown: readonly number[]): number | null {
  const oldest = shown[0];
  if (oldest === undefined) return null;
  return selectable.includes(oldest - 1) ? oldest - 1 : null;
}

/** { from: 2023, to: 2025 } → [2023, 2024, 2025] */
export function yearsInRange(range: YearRange): number[] {
  const years: number[] = [];
  for (let y = range.from; y <= range.to; y++) years.push(y);
  return years;
}

/** [2020, 2021, 2023] → "2020–2021, 2023" */
export function describeYears(years: readonly number[]): string {
  const sorted = [...new Set(years)].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  let prev = start;
  for (const y of [...sorted.slice(1), undefined]) {
    if (y !== undefined && prev !== undefined && y === prev + 1) {
      prev = y;
      continue;
    }
    if (start !== undefined && prev !== undefined) parts.push(start === prev ? `${start}` : `${start}–${prev}`);
    start = y;
    prev = y;
  }
  return parts.join(", ");
}

/**
 * The page URL with one count recorded; the default is left out so plain
 * links stay short. Other parameters (tab, the other count) are kept.
 */
export function urlWithCount(href: string, name: string, count: number, defaultCount: number): string {
  const url = new URL(href);
  if (count === defaultCount) url.searchParams.delete(name);
  else url.searchParams.set(name, String(count));
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Whether a column for a year this many years before the newest one is shown when `count` years are. */
export function isShown(age: number, count: number): boolean {
  return age >= 0 && age < count;
}

/** Unbroken years as a label: [2023, 2024, 2025] → "FY2023–FY2025", [2025] → "FY2025", [] → "none". */
export function fiscalYearsLabel(years: readonly number[]): string {
  const first = years[0];
  const last = years.at(-1);
  if (first === undefined || last === undefined) return "none";
  return first === last ? `FY${first}` : `FY${first}–FY${last}`;
}
