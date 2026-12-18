/**
 * Refreshes sec_tickers from the SEC's company_tickers.json (one request):
 * every ticker the SEC knows, so search can offer any company, not only the
 * ones already loaded (decisions 2026-12-18).
 *
 * Every row seen this run gets the same `refreshed_at`; afterwards, rows with
 * an older time are tickers the SEC no longer lists, and are deleted. A
 * suspiciously short list stops the refresh before anything is written, so a
 * broken download can't empty the table.
 */
import type { SecClient } from "../sec/client.ts";
import { parseCompanyTickers } from "../sec/tickers.ts";
import { COMPANY_TICKERS_URL } from "../sec/urls.ts";

/** The SEC lists about 10,000 tickers; far fewer means the download is wrong. */
export const MIN_EXPECTED_TICKERS = 5000;

export interface TickerRow {
  ticker: string;
  cik: string;
  name: string;
  refreshed_at: string;
}

export interface TickerStore {
  /** Inserts or updates by ticker; returns rows written. */
  upsertTickers(rows: readonly TickerRow[]): Promise<number>;
  /** Deletes rows last refreshed before `time`; returns rows deleted. */
  deleteTickersRefreshedBefore(time: string): Promise<number>;
}

export interface TickersRefreshResult {
  stored: number;
  removed: number;
}

export async function refreshTickers(sec: SecClient, store: TickerStore, now: () => string): Promise<TickersRefreshResult> {
  const entries = parseCompanyTickers(await sec.getJson(COMPANY_TICKERS_URL));
  if (entries.size < MIN_EXPECTED_TICKERS) {
    throw new Error(
      `SEC ticker list has only ${entries.size} entries (expected at least ${MIN_EXPECTED_TICKERS}); nothing was changed`,
    );
  }
  const refreshedAt = now();
  const rows = [...entries.values()].map((e) => ({ ticker: e.ticker, cik: e.cik, name: e.title, refreshed_at: refreshedAt }));
  const stored = await store.upsertTickers(rows);
  const removed = await store.deleteTickersRefreshedBefore(refreshedAt);
  return { stored, removed };
}
