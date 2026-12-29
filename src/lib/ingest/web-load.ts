/**
 * Loading a company's numbers when its page is visited (phase 1, steps 3–5;
 * decisions 2026-12-18). Decides whether to run, so one company is loaded
 * once and the SEC and the database are protected:
 *  - already loaded with numbers under a week old → nothing to do (works even
 *    with loading switched off);
 *  - already loaded with older numbers → refresh them quietly if loading is
 *    on, nothing is running and the caps allow; otherwise keep the stored
 *    numbers. A refresh counts toward the caps like a first load, and a
 *    failed one never shows the reader an error;
 *  - saved without any numbers because its load was cut off → load it again,
 *    like a new company (decisions 2026-12-29);
 *  - loading switched off (WEB_LOADS_ENABLED isn't "true") → disabled;
 *  - not in the SEC's ticker list → not found;
 *  - a recent load found no 10-K (a fund or a foreign filer) → that
 *    explanation again, without asking the SEC;
 *  - a load started in the last few minutes (by this or another server) →
 *    "loading", and the page asks again shortly;
 *  - this visitor started too many loads in the last hour, or the site too
 *    many today (UTC) → limited;
 *  - Filer's storage is nearly full (space.ts) → full; refreshes go on, since
 *    they replace numbers rather than add them;
 *  - otherwise run it. Requests to this server for the same ticker while it
 *    runs share that one run.
 * Counts come from ingestion_runs, so they hold across servers. Checking and
 * starting aren't one atomic step, so a burst of simultaneous requests can
 * pass a cap by a few loads.
 * The database lookups and the run are passed in, so this is tested without
 * Supabase or the SEC.
 */
import type { Env } from "../env.ts";
import { SecHttpError } from "../sec/client.ts";
import { NO_ANNUAL_REPORT, NoAnnualReportError } from "./no-annual-report.ts";

export type LoadOutcome =
  | { status: "loaded" }
  /** Was loaded, and its numbers were just refreshed: the page should re-render. */
  | { status: "refreshed" }
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "disabled"; message: string }
  | { status: "limited"; message: string }
  | { status: "full"; message: string }
  | { status: "no_data"; message: string }
  | { status: "failed"; message: string };

export interface WebLoadConfig {
  enabled: boolean;
  /** New companies loaded from the website per UTC day, across all visitors. */
  dailyLimit: number;
  /** Loads one visitor can start per rolling hour. */
  hourlyPerVisitor: number;
}

export const DEFAULT_DAILY_LOADS = 100;
export const DEFAULT_HOURLY_LOADS_PER_VISITOR = 10;

/** Off unless WEB_LOADS_ENABLED is "true": a deploy that forgets the setting can't be used to load companies. */
export function webLoadConfig(env: Env): WebLoadConfig {
  const positive = (name: string, fallback: number) => {
    const n = Number(env[name]);
    return Number.isInteger(n) && n > 0 ? n : fallback;
  };
  return {
    enabled: env.WEB_LOADS_ENABLED?.trim().toLowerCase() === "true",
    dailyLimit: positive("WEB_LOAD_DAILY_LIMIT", DEFAULT_DAILY_LOADS),
    hourlyPerVisitor: positive("WEB_LOAD_HOURLY_PER_VISITOR", DEFAULT_HOURLY_LOADS_PER_VISITOR),
  };
}

export interface WebLoadDeps {
  config: WebLoadConfig;
  /** Visitor key (visitor.ts): an HMAC of the IP, never the IP itself. */
  visitor: string;
  /**
   * When the company's numbers were last computed (newest ratios.computed_at):
   * undefined when it isn't loaded, null when it's loaded without any numbers
   * (e.g. a fund the SEC has no financial data for; nothing to refresh).
   */
  numbersUpdatedAt(ticker: string): Promise<string | null | undefined>;
  /** The newest numbers run for this ticker, if any; asked only for a company without numbers. */
  lastRun(ticker: string): Promise<LastRun | null>;
  inSecList(ticker: string): Promise<boolean>;
  /** The explanation from a load in the last 30 days that found no 10-K, if any (no-annual-report.ts). */
  knownNoAnnualReport(ticker: string): Promise<string | null>;
  /** Start time (ISO) of the newest still-running load for this ticker, if any. */
  runningSince(ticker: string): Promise<string | null>;
  /** Website loads started since `since` (ISO), all or only this visitor's. */
  countLoadsSince(since: string, visitor?: string): Promise<number>;
  /** Whether the database or file storage is nearly full (space.ts). */
  nearlyFull(): Promise<boolean>;
  run(ticker: string, visitor: string, reason: LoadReason): Promise<void>;
  nowMs(): number;
}

export interface LastRun {
  status: string;
  error: string | null;
}

/**
 * Whether a company has no numbers because its load never finished: the server
 * stopped, or the database or the SEC couldn't be reached. Not when the SEC has
 * none to give (a finished run, a fund, or no data file: HTTP 404).
 */
export function wasCutOff(run: LastRun | null): boolean {
  if (run === null) return false;
  if (run.status === "running") return true;
  const error = run.error ?? "";
  return run.status === "failed" && !error.startsWith(NO_ANNUAL_REPORT) && !error.includes("HTTP 404");
}

export type LoadReason = "first_load" | "refresh";

/** Stored numbers older than this are refreshed on the next visit. */
export const REFRESH_AFTER_MS = 7 * 24 * 60 * 60_000;

export function isStale(updatedAt: string, nowMs: number): boolean {
  return nowMs - Date.parse(updatedAt) >= REFRESH_AFTER_MS;
}

/** A "running" row older than this is a load that died (e.g. the server stopped); it no longer blocks. */
export const STALE_RUN_MS = 2 * 60_000;
const HOUR_MS = 60 * 60_000;

const inFlight = new Map<string, Promise<LoadOutcome>>();

/** Midnight UTC at the start of the day containing `ms`. */
export function startOfUtcDay(ms: number): string {
  const d = new Date(ms);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString();
}

export async function loadCompanyNumbers(ticker: string, deps: WebLoadDeps): Promise<LoadOutcome> {
  const shared = inFlight.get(ticker);
  if (shared) return shared;

  const updatedAt = await deps.numbersUpdatedAt(ticker);
  const cutOff = updatedAt === null && wasCutOff(await deps.lastRun(ticker));
  if (updatedAt !== undefined && !cutOff) return refreshIfStale(ticker, updatedAt, deps);

  if (!deps.config.enabled) {
    return { status: "disabled", message: "Loading new companies is switched off right now. Companies already loaded still work." };
  }
  if (!(await deps.inSecList(ticker))) return { status: "not_found" };
  const known = await deps.knownNoAnnualReport(ticker);
  if (known !== null) return { status: "no_data", message: known };
  if (await isRunning(ticker, deps)) return { status: "loading" };
  const refusal = await capRefusal(deps);
  if (refusal) return refusal;
  if (await deps.nearlyFull()) {
    return { status: "full", message: "Filer's storage is nearly full, so new companies are paused. Companies already loaded still work." };
  }
  return start(ticker, deps, "first_load");
}

/** Loaded already: refresh old numbers if allowed; any refusal keeps the stored ones. */
async function refreshIfStale(ticker: string, updatedAt: string | null, deps: WebLoadDeps): Promise<LoadOutcome> {
  if (updatedAt === null || !isStale(updatedAt, deps.nowMs())) return { status: "loaded" };
  if (!deps.config.enabled || (await isRunning(ticker, deps)) || (await capRefusal(deps))) return { status: "loaded" };
  return start(ticker, deps, "refresh");
}

async function isRunning(ticker: string, deps: WebLoadDeps): Promise<boolean> {
  const since = await deps.runningSince(ticker);
  return since !== null && deps.nowMs() - Date.parse(since) < STALE_RUN_MS;
}

/** A "limited" outcome when this visitor's hourly or the site's daily cap is reached; null otherwise. */
async function capRefusal(deps: WebLoadDeps): Promise<LoadOutcome | null> {
  const now = deps.nowMs();
  const mine = await deps.countLoadsSince(new Date(now - HOUR_MS).toISOString(), deps.visitor);
  if (mine >= deps.config.hourlyPerVisitor) {
    const n = deps.config.hourlyPerVisitor;
    return {
      status: "limited",
      message: `You've reached the limit of ${n} new ${n === 1 ? "company" : "companies"} per hour. Try again later; companies already loaded still work.`,
    };
  }
  const today = await deps.countLoadsSince(startOfUtcDay(now));
  if (today >= deps.config.dailyLimit) {
    return {
      status: "limited",
      message: "The site has loaded as many new companies as it can today. Try again tomorrow (UTC); companies already loaded still work.",
    };
  }
  return null;
}

/** Runs once per ticker on this server; requests arriving meanwhile share the run. */
function start(ticker: string, deps: WebLoadDeps, reason: LoadReason): Promise<LoadOutcome> {
  const raced = inFlight.get(ticker);
  if (raced) return raced;
  const attempt = run(ticker, deps, reason).finally(() => inFlight.delete(ticker));
  inFlight.set(ticker, attempt);
  return attempt;
}

async function run(ticker: string, deps: WebLoadDeps, reason: LoadReason): Promise<LoadOutcome> {
  try {
    await deps.run(ticker, deps.visitor, reason);
    return { status: reason === "refresh" ? "refreshed" : "loaded" };
  } catch (error) {
    if (reason === "refresh") {
      // The stored numbers are still there: keep showing them.
      console.error(`web refresh ${ticker}:`, error instanceof Error ? error.message : error);
      return { status: "loaded" };
    }
    if (error instanceof NoAnnualReportError) return { status: "no_data", message: error.message };
    // No company-facts file: funds, many foreign filers, very new companies.
    if (error instanceof SecHttpError && error.status === 404) {
      return { status: "no_data", message: "The SEC has no XBRL financial data for this company." };
    }
    console.error(`web load ${ticker}:`, error instanceof Error ? error.message : error);
    return { status: "failed", message: "Couldn't load this company from the SEC. Try again in a minute." };
  }
}
