/**
 * Whether opening a company's page may write its intro (decisions
 * 2026-12-23). The page asks once when the newest annual report has no
 * intro; the server decides again from the database, then the guardrails:
 *  - switched off unless INTROS_ENABLED is "true";
 *  - one intro per company at a time;
 *  - 10 per visitor per rolling hour, 70 per UTC day site-wide (about $5);
 *  - refused at 90% of the database or file storage space, like downloads.
 * Counts come from ingestion_runs (mode "intro"), so they hold across servers.
 */
import type { Env } from "../env.ts";
import { startOfUtcDay } from "../ingest/web-load.ts";
import { FULL_AT, textLoadConfig, type TextLoadConfig } from "../text-load/web-text-load.ts";
import { introState, type IntroFiling, type IntroRow } from "./state.ts";

export type IntroOutcome =
  /** Something changed: the page should read itself again. */
  | { status: "done" }
  | { status: "busy" }
  | { status: "not_found" | "disabled" | "limited" | "full" | "failed"; message: string };

export const DEFAULT_INTRO_DAILY = 70;
export const DEFAULT_INTRO_HOURLY_PER_VISITOR = 10;

export function introConfig(env: Env): TextLoadConfig {
  const positive = (name: string, fallback: number) => {
    const n = Number(env[name]);
    return Number.isInteger(n) && n > 0 ? n : fallback;
  };
  return {
    // The same space limits as downloads.
    ...textLoadConfig(env),
    enabled: env.INTROS_ENABLED?.trim().toLowerCase() === "true",
    dailyLimit: positive("INTRO_DAILY_LIMIT", DEFAULT_INTRO_DAILY),
    hourlyPerVisitor: positive("INTRO_HOURLY_PER_VISITOR", DEFAULT_INTRO_HOURLY_PER_VISITOR),
  };
}

export interface IntroCompanyRow {
  id: number;
  name: string;
  ticker: string;
  cik: string;
  filings: IntroFiling[];
  intros: IntroRow[];
}

export interface WebIntroDeps {
  config: TextLoadConfig;
  visitor: string;
  company(ticker: string): Promise<IntroCompanyRow | null>;
  /** Start time (ISO) of the newest still-running intro for the company, if any. */
  runningSince(companyId: number): Promise<string | null>;
  /** Website intros started since `since` (ISO), all or only this visitor's. */
  countSince(since: string, visitor?: string): Promise<number>;
  spaceUsed(): Promise<{ databaseBytes: number; storageBytes: number }>;
  run(company: IntroCompanyRow, filingId: number, visitor: string): Promise<unknown>;
  nowMs(): number;
}

/** A "running" row older than this is a run that died; it no longer blocks. */
export const STALE_INTRO_RUN_MS = 2 * 60_000;
const HOUR_MS = 60 * 60_000;

const inFlight = new Map<number, Promise<IntroOutcome>>();

export async function loadIntro(ticker: string, deps: WebIntroDeps): Promise<IntroOutcome> {
  const { config } = deps;
  const company = await deps.company(ticker);
  if (!company) return { status: "not_found", message: "This company isn't loaded yet." };
  const { write } = introState(company.filings, company.intros);
  if (!write) return { status: "done" };
  if (!config.enabled) return { status: "disabled", message: "Introductions are switched off right now." };

  const shared = inFlight.get(company.id);
  if (shared) return shared;
  const now = deps.nowMs();
  const since = await deps.runningSince(company.id);
  if (since !== null && now - Date.parse(since) < STALE_INTRO_RUN_MS) return { status: "busy" };

  const later = "No introduction yet:";
  if ((await deps.countSince(new Date(now - HOUR_MS).toISOString(), deps.visitor)) >= config.hourlyPerVisitor) {
    return { status: "limited", message: `${later} you've reached the limit of ${config.hourlyPerVisitor} new introductions per hour.` };
  }
  if ((await deps.countSince(startOfUtcDay(now))) >= config.dailyLimit) {
    return { status: "limited", message: `${later} the site has written as many as it can today. Try again tomorrow (UTC).` };
  }
  const space = await deps.spaceUsed();
  if (space.databaseBytes >= FULL_AT * config.databaseLimitBytes || space.storageBytes >= FULL_AT * config.storageLimitBytes) {
    return { status: "full", message: `${later} Filer's storage is nearly full, so new ones are paused.` };
  }

  // Another request may have started one while this one was checking.
  const raced = inFlight.get(company.id);
  if (raced) return raced;
  const attempt = deps
    .run(company, write.id, deps.visitor)
    .then((): IntroOutcome => ({ status: "done" }))
    .catch((error: unknown): IntroOutcome => {
      console.error(`intro ${company.ticker}:`, error instanceof Error ? error.message : error);
      return { status: "failed", message: "Couldn't write an introduction right now. Reload the page to try again." };
    })
    .finally(() => inFlight.delete(company.id));
  inFlight.set(company.id, attempt);
  return attempt;
}
