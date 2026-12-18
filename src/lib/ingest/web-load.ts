/**
 * Loading a company's numbers when its page is visited (phase 1, step 3;
 * decisions 2026-12-18). Decides whether to run, so one company is loaded
 * once even if several people open it at the same moment:
 *  - already loaded → nothing to do;
 *  - not in the SEC's ticker list → not found;
 *  - a load started in the last few minutes (by this or another server) →
 *    "loading", and the page asks again shortly;
 *  - otherwise run it. Requests to this server for the same ticker while it
 *    runs share that one run.
 * The database lookups and the run are passed in, so this is tested without
 * Supabase or the SEC. Caps per visitor and per day come in step 4.
 */
import { SecHttpError } from "../sec/client.ts";

export type LoadOutcome =
  | { status: "loaded" }
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "no_data"; message: string }
  | { status: "failed"; message: string };

export interface WebLoadDeps {
  isLoaded(ticker: string): Promise<boolean>;
  inSecList(ticker: string): Promise<boolean>;
  /** Start time (ISO) of the newest still-running load for this ticker, if any. */
  runningSince(ticker: string): Promise<string | null>;
  run(ticker: string): Promise<void>;
  nowMs(): number;
}

/** A "running" row older than this is a load that died (e.g. the server stopped); it no longer blocks. */
export const STALE_RUN_MS = 2 * 60_000;

const inFlight = new Map<string, Promise<LoadOutcome>>();

export async function loadCompanyNumbers(ticker: string, deps: WebLoadDeps): Promise<LoadOutcome> {
  const shared = inFlight.get(ticker);
  if (shared) return shared;

  if (await deps.isLoaded(ticker)) return { status: "loaded" };
  if (!(await deps.inSecList(ticker))) return { status: "not_found" };
  const since = await deps.runningSince(ticker);
  if (since !== null && deps.nowMs() - Date.parse(since) < STALE_RUN_MS) return { status: "loading" };

  // Checked again: another request may have started while we awaited the lookups.
  const raced = inFlight.get(ticker);
  if (raced) return raced;
  const attempt = run(ticker, deps).finally(() => inFlight.delete(ticker));
  inFlight.set(ticker, attempt);
  return attempt;
}

async function run(ticker: string, deps: WebLoadDeps): Promise<LoadOutcome> {
  try {
    await deps.run(ticker);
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
