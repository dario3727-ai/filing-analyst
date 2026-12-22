/**
 * Whether a visitor's annual report download (10-K or 20-F) may run (phase 2, step 3; decisions
 * 2026-12-20). The page asks for one fiscal year at a time and sends the
 * whole selection with it, so the server checks the same rules the picker
 * shows (a page can be edited), then the guardrails:
 *  - the company must be loaded and the year's report listed;
 *  - a year found unreadable before says so at once (ingest/unreadable.ts);
 *  - a year already embedded is "done" at once; a year stored but not yet
 *    split or embedded runs again and continues where it stopped (decisions
 *    2026-12-20, step 6), so a stopped download resumes;
 *  - switched off unless TEXT_LOADS_ENABLED is "true";
 *  - the selection: at most 5 new years, no gaps (estimate.ts);
 *  - one download per company at a time;
 *  - 10 10-Ks per visitor per rolling hour, 20 per UTC day site-wide;
 *  - refused at 90% of the database or file storage space.
 * Counts come from ingestion_runs (mode "text"), so they hold across servers.
 * Every outside lookup is passed in, so this is tested with fakes.
 */
import type { Env } from "../env.ts";
import { reportName } from "../filings/forms.ts";
import { UnreadableReportError, unreadableMessage, unreadableReason } from "../ingest/unreadable.ts";
import { startOfUtcDay } from "../ingest/web-load.ts";
import { estimateTextLoad } from "./estimate.ts";

export type TextLoadOutcome =
  | { status: "done"; year: number; seconds?: number }
  | { status: "busy"; message: string }
  | { status: "not_found"; message: string }
  | { status: "invalid"; message: string }
  | { status: "disabled"; message: string }
  | { status: "limited"; message: string }
  | { status: "full"; message: string }
  | { status: "unreadable"; message: string }
  | { status: "failed"; message: string };

export interface TextLoadConfig {
  enabled: boolean;
  dailyLimit: number;
  hourlyPerVisitor: number;
  databaseLimitBytes: number;
  storageLimitBytes: number;
}

export const DEFAULT_TEXT_DAILY = 20;
export const DEFAULT_TEXT_HOURLY_PER_VISITOR = 10;
/** Supabase free plan: 500 MB database, 1 GB file storage. Raise the settings after an upgrade. */
export const DEFAULT_DATABASE_LIMIT_MB = 500;
export const DEFAULT_STORAGE_LIMIT_MB = 1024;
/** New downloads stop at this share of either limit. */
export const FULL_AT = 0.9;

const MB = 1024 * 1024;

export function textLoadConfig(env: Env): TextLoadConfig {
  const positive = (name: string, fallback: number) => {
    const n = Number(env[name]);
    return Number.isInteger(n) && n > 0 ? n : fallback;
  };
  return {
    enabled: env.TEXT_LOADS_ENABLED?.trim().toLowerCase() === "true",
    dailyLimit: positive("TEXT_LOAD_DAILY_LIMIT", DEFAULT_TEXT_DAILY),
    hourlyPerVisitor: positive("TEXT_LOAD_HOURLY_PER_VISITOR", DEFAULT_TEXT_HOURLY_PER_VISITOR),
    databaseLimitBytes: positive("DATABASE_LIMIT_MB", DEFAULT_DATABASE_LIMIT_MB) * MB,
    storageLimitBytes: positive("STORAGE_LIMIT_MB", DEFAULT_STORAGE_LIMIT_MB) * MB,
  };
}

export interface TextLoadCompany {
  id: number;
  ticker: string;
  cik: string;
  /** Every listed 10-K or 20-F year, where its file is stored, and how far it got (downloaded → parsed → embedded, or failed). */
  filings: { fiscal_year: number; form: string; storage_path: string | null; status: string }[];
}

export interface TextLoadRequest {
  year: number;
  /** All the years the visitor picked, including `year`. */
  selection: number[];
}

export interface WebTextLoadDeps {
  config: TextLoadConfig;
  visitor: string;
  company(ticker: string): Promise<TextLoadCompany | null>;
  /** Start time (ISO) of the newest still-running text download for the company, if any. */
  runningSince(companyId: number): Promise<string | null>;
  /** Website 10-K downloads started since `since` (ISO), all or only this visitor's. */
  countSince(since: string, visitor?: string): Promise<number>;
  spaceUsed(): Promise<{ databaseBytes: number; storageBytes: number }>;
  run(company: TextLoadCompany, year: number, visitor: string): Promise<{ seconds: number }>;
  nowMs(): number;
}

/** A "running" row older than this is a download that died; it no longer blocks. */
export const STALE_TEXT_RUN_MS = 3 * 60_000;
const HOUR_MS = 60 * 60_000;

const inFlight = new Map<string, Promise<TextLoadOutcome>>();

export async function loadTenK(ticker: string, request: TextLoadRequest, deps: WebTextLoadDeps): Promise<TextLoadOutcome> {
  const { year, selection } = request;
  const company = await deps.company(ticker);
  if (!company) return { status: "not_found", message: "This company isn't loaded yet. Open its page first to load its numbers." };
  const name = reportName(company.filings.map((f) => f.form));
  const listed = new Set(company.filings.map((f) => f.fiscal_year));
  if (!listed.has(year)) return { status: "not_found", message: `No ${name} is listed for fiscal ${year}.` };
  const downloaded = company.filings.filter((f) => f.status === "embedded").map((f) => f.fiscal_year);
  if (downloaded.includes(year)) return { status: "done", year };

  const failed = company.filings.find((f) => f.fiscal_year === year && f.status === "failed");
  if (failed) return { status: "unreadable", message: unreadableMessage([year], failed.form, unreadableReason(failed)) };

  if (!deps.config.enabled) {
    return { status: "disabled", message: `Downloading ${name}s is switched off right now. Companies already downloaded still work.` };
  }
  if (!selection.includes(year) || selection.some((y) => !listed.has(y))) {
    return { status: "invalid", message: `Pick years from the company's listed ${name}s.` };
  }
  const problem = estimateTextLoad(selection, downloaded).problem;
  if (problem) return { status: "invalid", message: problem };

  const key = `${company.id}:${year}`;
  const shared = inFlight.get(key);
  if (shared) return shared;
  const since = await deps.runningSince(company.id);
  const now = deps.nowMs();
  if (since !== null && now - Date.parse(since) < STALE_TEXT_RUN_MS) {
    return { status: "busy", message: "Another download for this company is running. Try again in a minute." };
  }

  const mine = await deps.countSince(new Date(now - HOUR_MS).toISOString(), deps.visitor);
  if (mine >= deps.config.hourlyPerVisitor) {
    return {
      status: "limited",
      message: `You've reached the limit of ${deps.config.hourlyPerVisitor} ${name} downloads per hour. Try again later; downloaded years still work.`,
    };
  }
  const today = await deps.countSince(startOfUtcDay(now));
  if (today >= deps.config.dailyLimit) {
    return { status: "limited", message: "The site has downloaded as many annual reports as it can today. Try again tomorrow (UTC); downloaded years still work." };
  }
  const space = await deps.spaceUsed();
  if (space.databaseBytes >= FULL_AT * deps.config.databaseLimitBytes || space.storageBytes >= FULL_AT * deps.config.storageLimitBytes) {
    return { status: "full", message: "Filer's storage is nearly full, so new downloads are paused. Companies already downloaded still work." };
  }

  const raced = inFlight.get(key);
  if (raced) return raced;
  const attempt = run(company, year, deps).finally(() => inFlight.delete(key));
  inFlight.set(key, attempt);
  return attempt;
}

async function run(company: TextLoadCompany, year: number, deps: WebTextLoadDeps): Promise<TextLoadOutcome> {
  try {
    const { seconds } = await deps.run(company, year, deps.visitor);
    return { status: "done", year, seconds };
  } catch (error) {
    if (error instanceof UnreadableReportError) return { status: "unreadable", message: error.message };
    console.error(`text load ${company.ticker} ${year}:`, error instanceof Error ? error.message : error);
    return { status: "failed", message: `Couldn't download the fiscal ${year} ${company.filings.find((f) => f.fiscal_year === year)?.form ?? "report"}. Try again in a minute; years already done are kept.` };
  }
}
