/**
 * What downloading a company's 10-Ks will cost and how long it will take,
 * shown before the visitor starts (phase 2, step 1; decisions 2026-12-20).
 *
 * Only "What changed" costs Claude money: Haiku summarizes each changed risk
 * factor between two back-to-back years. Downloading, splitting and embedding
 * cost nothing from Claude. The figures below were measured on this project's
 * own 14 year pairs (seven companies, fiscal 2023–2025); a company's real
 * count isn't known until its 10-Ks are compared, so the estimate is a range.
 * The actual cost is recorded from each reply when the load runs (step 4).
 */
import { consecutivePairs } from "../risks/pipeline.ts";

/** Haiku 5.5 standard prices, US dollars per million tokens (prompts up to 100K; ours are under 7K). Checked 2026-12-20. */
export const HAIKU_INPUT_PER_MTOK = 0.1;
export const HAIKU_OUTPUT_PER_MTOK = 0.5;

/** Average tokens per summary: 422,123 in and 44,449 out over 260 summaries (batches of 2026-11-25). */
export const SUMMARY_INPUT_TOKENS = 1624;
export const SUMMARY_OUTPUT_TOKENS = 171;

/** Summaries per year pair: 11–32 over the 14 measured pairs, and 94 for Alibaba's 20-Fs, the most seen (2026-12-21). */
export const SUMMARIES_PER_PAIR = { low: 11, typical: 18, high: 94 } as const;

/**
 * Wait time per 10-K (download from the SEC, split into sections, embed) and
 * per summary round. First estimates, from the full runs of 2026-11-24 (three
 * 10-Ks downloaded with the numbers in 9–15 s); step 3 measures them properly.
 */
export const SECONDS_PER_10K = 20;
export const SECONDS_PER_SUMMARY_ROUND = 5;
/** Summaries requested at the same time (normal calls, decisions 2026-12-20). */
export const SUMMARY_CONCURRENCY = 8;

/** Most years one company can download at once (decisions 2026-12-20). */
export const MAX_YEARS_PER_LOAD = 5;

export interface TextLoadEstimate {
  /** Years that would be downloaded, oldest first (selected and not already downloaded). */
  toDownload: number[];
  /** Back-to-back year pairs whose risk factors would newly be compared, oldest first. */
  newPairs: [number, number][];
  /**
   * Selected years the Text tab couldn't use: it reads only the newest unbroken
   * run of downloaded years, so a year cut off by a gap would sit unused.
   */
  unusable: number[];
  /** Claude cost in US dollars for the new pairs' summaries. */
  claudeCost: { low: number; typical: number; high: number };
  /** Seconds, for the typical number of summaries. */
  waitSeconds: number;
  /** Why the selection can't start as it is; null when it can. */
  problem: string | null;
}

const SUMMARY_COST = (SUMMARY_INPUT_TOKENS * HAIKU_INPUT_PER_MTOK + SUMMARY_OUTPUT_TOKENS * HAIKU_OUTPUT_PER_MTOK) / 1_000_000;

/** The newest unbroken run of years in a set, oldest first. */
function newestRun(years: readonly number[]): number[] {
  const sorted = [...new Set(years)].sort((a, b) => b - a);
  const run: number[] = [];
  for (const y of sorted) {
    if (run.length > 0 && y !== run[0]! - 1) break;
    run.unshift(y);
  }
  return run;
}

export function estimateTextLoad(selected: readonly number[], alreadyDownloaded: readonly number[] = []): TextLoadEstimate {
  const have = new Set(alreadyDownloaded);
  const toDownload = [...new Set(selected)].filter((y) => !have.has(y)).sort((a, b) => a - b);
  const after = [...have, ...toDownload];

  const usable = new Set(newestRun(after));
  const unusable = toDownload.filter((y) => !usable.has(y));

  const before = new Set(consecutivePairs([...have]).map(([a]) => a));
  const newPairs = consecutivePairs([...after]).filter(([a, b]) => usable.has(a) && usable.has(b) && !before.has(a));

  const cost = (perPair: number) => round(newPairs.length * perPair * SUMMARY_COST);
  const rounds = Math.ceil((newPairs.length * SUMMARIES_PER_PAIR.typical) / SUMMARY_CONCURRENCY);

  let problem: string | null = null;
  if (toDownload.length === 0) problem = "Pick at least one year that isn't downloaded yet.";
  else if (toDownload.length > MAX_YEARS_PER_LOAD) problem = `Pick at most ${MAX_YEARS_PER_LOAD} years at a time.`;
  else if (unusable.length > 0) {
    problem = `Pick years without gaps: ${unusable.join(", ")} wouldn't be used, because Filer reads only the newest unbroken run of years.`;
  }

  return {
    toDownload,
    newPairs,
    unusable,
    claudeCost: { low: cost(SUMMARIES_PER_PAIR.low), typical: cost(SUMMARIES_PER_PAIR.typical), high: cost(SUMMARIES_PER_PAIR.high) },
    waitSeconds: toDownload.length * SECONDS_PER_10K + rounds * SECONDS_PER_SUMMARY_ROUND,
    problem,
  };
}

/** The two most recent 10-K years not downloaded yet: the picker's default (decisions 2026-12-20). */
export function defaultYears(available: readonly number[], alreadyDownloaded: readonly number[] = []): number[] {
  const have = new Set(alreadyDownloaded);
  return [...new Set(available)]
    .filter((y) => !have.has(y))
    .sort((a, b) => b - a)
    .slice(0, 2)
    .sort((a, b) => a - b);
}

/** Dollars to 6 decimal places: fractions of a cent stay visible, float noise doesn't. */
function round(dollars: number): number {
  return Math.round(dollars * 1_000_000) / 1_000_000;
}

/** Dollars at two significant digits, so fractions of a cent stay readable: $0.0045, $0.018. */
export function formatUsd(dollars: number): string {
  return dollars === 0 ? "$0" : `$${Number(dollars.toPrecision(2))}`;
}

/** "about 55 seconds", "about 2 minutes". */
export function formatWait(seconds: number): string {
  if (seconds < 90) return `about ${Math.max(5, Math.round(seconds / 5) * 5)} seconds`;
  return `about ${Math.round(seconds / 60)} minutes`;
}
