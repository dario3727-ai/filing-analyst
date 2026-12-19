/**
 * Loading a company's numbers when its page is visited (phase 1, steps 3–4;
 * decisions 2026-12-18). Decides whether to run, so one company is loaded
 * once and the SEC and the database are protected:
 *  - already loaded → nothing to do (works even with loading switched off);
 *  - loading switched off (WEB_LOADS_ENABLED isn't "true") → disabled;
 *  - not in the SEC's ticker list → not found;
 *  - a load started in the last few minutes (by this or another server) →
 *    "loading", and the page asks again shortly;
 *  - this visitor started too many loads in the last hour, or the site too
 *    many today (UTC) → limited;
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

export type LoadOutcome =
  | { status: "loaded" }
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "disabled"; message: string }
  | { status: "limited"; message: string }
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
  isLoaded(ticker: string): Promise<boolean>;
  inSecList(ticker: string): Promise<boolean>;
  /** Start time (ISO) of the newest still-running load for this ticker, if any. */
  runningSince(ticker: string): Promise<string | null>;
  /** Website loads started since `since` (ISO), all or only this visitor's. */
  countLoadsSince(since: string, visitor?: string): Promise<number>;
  run(ticker: string, visitor: string): Promise<void>;
  nowMs(): number;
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

  if (await deps.isLoaded(ticker)) return { status: "loaded" };
  if (!deps.config.enabled) {
    return { status: "disabled", message: "Loading new companies is switched off right now. Companies already loaded still work." };
  }
  if (!(await deps.inSecList(ticker))) return { status: "not_found" };
  const since = await deps.runningSince(ticker);
  const now = deps.nowMs();
  if (since !== null && now - Date.parse(since) < STALE_RUN_MS) return { status: "loading" };

  const mine = await deps.countLoadsSince(new Date(now - HOUR_MS).toISOString(), deps.visitor);
  if (mine >= deps.config.hourlyPerVisitor) {
    return {
      status: "limited",
      message: `You've reached the limit of ${deps.config.hourlyPerVisitor} new ${deps.config.hourlyPerVisitor === 1 ? "company" : "companies"} per hour. Try again later; companies already loaded still work.`,
    };
  }
  const today = await deps.countLoadsSince(startOfUtcDay(now));
  if (today >= deps.config.dailyLimit) {
    return {
      status: "limited",
      message: "The site has loaded as many new companies as it can today. Try again tomorrow (UTC); companies already loaded still work.",
    };
  }

  // Checked again: another request may have started while we awaited the lookups.
  const raced = inFlight.get(ticker);
  if (raced) return raced;
  const attempt = run(ticker, deps).finally(() => inFlight.delete(ticker));
  inFlight.set(ticker, attempt);
  return attempt;
}

async function run(ticker: string, deps: WebLoadDeps): Promise<LoadOutcome> {
  try {
    await deps.run(ticker, deps.visitor);
    return { status: "loaded" };
  } catch (error) {
    // No company-facts file: funds, many foreign filers, very new companies.
    if (error instanceof SecHttpError && error.status === 404) {
      return { status: "no_data", message: "The SEC has no XBRL financial data for this company." };
    }
    console.error(`web load ${ticker}:`, error instanceof Error ? error.message : error);
    return { status: "failed", message: "Couldn't load this company from the SEC. Try again in a minute." };
  }
}
