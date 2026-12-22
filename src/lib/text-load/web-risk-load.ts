/**
 * What changed for a visitor (phase 2, step 4; decisions 2026-12-20): after
 * 10-Ks are downloaded, the page asks for the comparisons one pair of years
 * at a time, newest first. Each request compares one back-to-back pair in
 * the company's newest unbroken run of downloaded years, with normal Claude
 * calls (risks/direct.ts), and records the actual cost in ingestion_runs
 * (mode "risks"), which the public comparison_costs view shows.
 *
 * Guardrails: the same off switch as downloads (TEXT_LOADS_ENABLED), one
 * comparison per company at a time, and a daily cap. Pairs only appear when
 * 10-Ks are downloaded (capped at 20 a day), so the cap is twice that, room
 * for a retry of each.
 */
import { consecutivePairs } from "../risks/pipeline.ts";
import { selectableYears } from "../web/years.ts";
import { startOfUtcDay } from "../ingest/web-load.ts";
import type { TextLoadConfig } from "./web-text-load.ts";

export interface RiskLoadCompany {
  id: number;
  name: string;
  ticker: string;
  /** Fiscal years with a downloaded, readable report. */
  downloaded: number[];
  /** Each year's form, for the summary prompt. */
  forms?: Record<number, string>;
}

/** What's stored for one pair. */
export interface PairState {
  fromYear: number;
  toYear: number;
  rows: number;
  /** Rows that should have a Claude summary and don't (a failed request). */
  unsummarized: number;
  /** A comparison run finished for this pair (even one with no risks to compare). */
  compared: boolean;
}

export interface ComparisonResult {
  summaries: number;
  reused: number;
  failed: number;
  costUsd: number | null;
}

export type RiskLoadOutcome =
  | { status: "done"; pair: [number, number] | null; remaining: number; result?: ComparisonResult }
  | { status: "busy" | "not_found" | "disabled" | "limited" | "failed"; message: string };

export interface WebRiskLoadDeps {
  config: Pick<TextLoadConfig, "enabled" | "dailyLimit">;
  visitor: string;
  company(ticker: string): Promise<RiskLoadCompany | null>;
  pairStates(companyId: number): Promise<PairState[]>;
  /** Start time (ISO) of the newest still-running comparison for the company, if any. */
  runningSince(companyId: number): Promise<string | null>;
  /** Website comparisons started since `since` (ISO). */
  countSince(since: string): Promise<number>;
  run(company: RiskLoadCompany, pair: [number, number], visitor: string): Promise<ComparisonResult>;
  nowMs(): number;
}

/** A "running" comparison older than this died; it no longer blocks. */
export const STALE_RISK_RUN_MS = 3 * 60_000;

/** Pairs still to compare, newest first: no rows and never compared, or summaries missing. */
export function pendingPairs(downloaded: readonly number[], states: readonly PairState[]): [number, number][] {
  const byPair = new Map(states.map((s) => [`${s.fromYear}-${s.toYear}`, s]));
  return consecutivePairs(selectableYears(downloaded))
    .filter(([from, to]) => {
      const state = byPair.get(`${from}-${to}`);
      if (!state) return true;
      return (state.rows === 0 && !state.compared) || state.unsummarized > 0;
    })
    .reverse();
}

const inFlight = new Map<number, Promise<RiskLoadOutcome>>();

export async function compareNext(ticker: string, deps: WebRiskLoadDeps): Promise<RiskLoadOutcome> {
  const company = await deps.company(ticker);
  if (!company) return { status: "not_found", message: "This company isn't loaded yet." };
  const shared = inFlight.get(company.id);
  if (shared) return shared;

  const pending = pendingPairs(company.downloaded, await deps.pairStates(company.id));
  const pair = pending[0];
  if (!pair) return { status: "done", pair: null, remaining: 0 };

  if (!deps.config.enabled) {
    return { status: "disabled", message: "Comparing annual reports is switched off right now. Downloaded years still work in Ask the filings." };
  }
  const since = await deps.runningSince(company.id);
  if (since !== null && deps.nowMs() - Date.parse(since) < STALE_RISK_RUN_MS) {
    return { status: "busy", message: "A comparison for this company is already running. Try again in a minute." };
  }
  if ((await deps.countSince(startOfUtcDay(deps.nowMs()))) >= 2 * deps.config.dailyLimit) {
    return { status: "limited", message: "The site has run as many comparisons as it can today. Try again tomorrow (UTC)." };
  }

  const raced = inFlight.get(company.id);
  if (raced) return raced;
  const attempt = (async (): Promise<RiskLoadOutcome> => {
    try {
      const result = await deps.run(company, pair, deps.visitor);
      return { status: "done", pair, remaining: pending.length - 1, result };
    } catch (error) {
      console.error(`risk comparison ${company.ticker} ${pair.join("-")}:`, error instanceof Error ? error.message : error);
      return { status: "failed", message: `Couldn't compare FY${pair[0]} and FY${pair[1]}. Try again in a minute; the downloaded years still work.` };
    }
  })().finally(() => inFlight.delete(company.id));
  inFlight.set(company.id, attempt);
  return attempt;
}

/** What a comparison run records in ingestion_runs.counts. */
export function comparisonCounts(result: ComparisonResult & { rows: number; inputTokens: number; outputTokens: number; seconds: number }) {
  return {
    rows: result.rows,
    summaries: result.summaries,
    reused: result.reused,
    failed: result.failed,
    input_tokens: result.inputTokens,
    output_tokens: result.outputTokens,
    ...(result.costUsd === null ? {} : { cost_usd: Math.round(result.costUsd * 1e6) / 1e6 }),
    seconds: result.seconds,
  };
}
