/**
 * Server-side company search over every SEC ticker (sec_tickers, ~10,000
 * rows), marking which companies are already loaded (decisions 2026-12-18).
 * The list is too big to send to the browser, so the browser asks
 * /api/companies/search as the user types.
 *
 * The database narrows ~10,000 rows to a few dozen candidates (ticker prefix,
 * name prefix, name contains); `rankSearchResults` (pure, tested) orders them
 * with the same rules the old in-browser search used.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { matchCompanies } from "./search.ts";

export interface SearchResult {
  /** The ticker to open: for a loaded company, the one its page uses. */
  ticker: string;
  name: string;
  /** Already in `companies` (numbers and maybe 10-K text stored). */
  loaded: boolean;
}

export interface TickerCandidate {
  ticker: string;
  name: string;
  cik: string;
}

export const MAX_QUERY_LENGTH = 60;
export const MAX_RESULTS = 8;

/**
 * Trims and limits what the user typed. Keeps letters, digits, spaces and
 * the punctuation found in company names and tickers (. & ' , -); anything
 * else is dropped. Undefined when nothing searchable is left.
 */
export function cleanSearchQuery(raw: string | null): string | undefined {
  if (raw === null) return undefined;
  const cleaned = raw
    .replace(/[^\p{L}\p{N} .&',-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_QUERY_LENGTH)
    .trim();
  return /[\p{L}\p{N}]/u.test(cleaned) ? cleaned : undefined;
}

/** Escapes LIKE's wildcards so "_" or "%" in a query match only themselves. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Best matches first (exact ticker, ticker prefix, name prefix, word in the
 * name, anywhere in the name), at most `limit`. Loaded companies open under
 * their stored ticker; two tickers of one loaded company (share classes)
 * collapse into one result.
 */
export function rankSearchResults(
  candidates: readonly TickerCandidate[],
  loadedTickerByCik: ReadonlyMap<string, string>,
  query: string,
  limit = MAX_RESULTS,
): SearchResult[] {
  const unique = [...new Map(candidates.map((c) => [c.ticker, c])).values()];
  const results: SearchResult[] = [];
  const seen = new Set<string>();
  for (const c of matchCompanies(unique, query, unique.length, (c) => loadedTickerByCik.has(c.cik))) {
    const loadedTicker = loadedTickerByCik.get(c.cik);
    const ticker = loadedTicker ?? c.ticker;
    if (seen.has(ticker)) continue;
    seen.add(ticker);
    results.push({ ticker, name: c.name, loaded: loadedTicker !== undefined });
    if (results.length >= limit) break;
  }
  return results;
}

/** Candidate rows per database query; ranking picks the best few. */
const CANDIDATES_PER_QUERY = 40;

export async function searchCompanies(db: SupabaseClient, query: string): Promise<SearchResult[]> {
  const q = escapeLike(query);
  const candidates = (pattern: string, column: "ticker" | "name") =>
    db.from("sec_tickers").select("ticker, name, cik").ilike(column, pattern).order(column).limit(CANDIDATES_PER_QUERY);

  const answers = await Promise.all([candidates(`${q}%`, "ticker"), candidates(`${q}%`, "name"), candidates(`%${q}%`, "name")]);
  const rows: TickerCandidate[] = [];
  for (const { data, error } of answers) {
    if (error) throw new Error(`Searching tickers failed: ${error.message}`);
    // Untyped supabase-js rows; the select above names exactly these columns.
    rows.push(...((data ?? []) as unknown as TickerCandidate[]));
  }
  if (rows.length === 0) return [];

  const ciks = [...new Set(rows.map((r) => r.cik))];
  const { data: loaded, error } = await db.from("companies").select("cik, ticker").in("cik", ciks);
  if (error) throw new Error(`Reading loaded companies failed: ${error.message}`);
  const loadedTickerByCik = new Map(((loaded ?? []) as { cik: string; ticker: string }[]).map((c) => [c.cik, c.ticker]));
  return rankSearchResults(rows, loadedTickerByCik, query);
}
