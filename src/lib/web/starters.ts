/**
 * The companies listed when the landing page's search box is clicked before
 * anything is typed (decisions 2026-12-29): well-known names in a fixed, mixed
 * order, whether Filer has loaded them or not. Loading one doesn't move it.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SearchResult, TickerCandidate } from "./company-search.ts";

export const STARTERS: readonly string[] = [
  "TSLA", "WMT", "KO", "AAPL", "DIS", "NVDA", "SBUX", "JPM", "MSFT", "PFE",
  "NKE", "AMZN", "COST", "BA", "GOOGL", "TGT", "XOM", "NFLX", "BABA", "MCD",
  "V", "ADBE", "HD", "PEP", "DE", "META", "F", "LULU", "JNJ", "TSM",
  "UBER", "CAT", "KR", "ABNB", "PLTR", "INTC", "ULTA", "GM", "ORCL", "FIVE",
];

/** In the order of `order`, each marked loaded or not; a ticker the SEC no longer lists is left out. */
export function markStarters(
  candidates: readonly TickerCandidate[],
  loadedTickerByCik: ReadonlyMap<string, string>,
  order: readonly string[] = STARTERS,
): SearchResult[] {
  const byTicker = new Map(candidates.map((c) => [c.ticker, c]));
  return order.flatMap((t) => {
    const c = byTicker.get(t);
    if (!c) return [];
    const loadedTicker = loadedTickerByCik.get(c.cik);
    return [{ ticker: loadedTicker ?? c.ticker, name: c.name, loaded: loadedTicker !== undefined }];
  });
}

export async function starterCompanies(db: SupabaseClient): Promise<SearchResult[]> {
  const { data, error } = await db.from("sec_tickers").select("ticker, name, cik").in("ticker", [...STARTERS]);
  if (error) throw new Error(`Reading tickers failed: ${error.message}`);
  // Untyped supabase-js rows; the selects name exactly these columns.
  const rows = (data ?? []) as unknown as TickerCandidate[];
  const loaded = await db.from("companies").select("cik, ticker").in("cik", rows.map((r) => r.cik));
  if (loaded.error) throw new Error(`Reading loaded companies failed: ${loaded.error.message}`);
  return markStarters(rows, new Map(((loaded.data ?? []) as { cik: string; ticker: string }[]).map((c) => [c.cik, c.ticker])));
}
