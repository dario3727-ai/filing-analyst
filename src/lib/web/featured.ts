/**
 * The companies offered as buttons under the landing page's search box: ones
 * where everything is ready (an intro, and at least two years of searchable
 * reports, all compared), so a click never leads to a wait. Pure.
 */
import { displayName, shortName } from "./company-name.ts";
import type { SearchResult } from "./company-search.ts";

export const FEATURED_COUNT = 6;
/** Offered on the loading screen, to look at while waiting. */
export const WAITING_COUNT = 5;
/** Listed under the landing page's search box when it is clicked, before anything is typed. */
export const STARTER_COUNT = 6;
/** Shown first when ready; the rest fill any free places by ticker. */
const FIRST = ["PLTR", "NVDA", "WMT", "COST", "KR", "FIVE", "ADBE", "BABA", "JPM", "NKE", "TGT", "TSM"];

export interface FeaturedCandidate {
  ticker: string;
  name: string;
  /** Reports whose text can be searched. */
  searchable: number;
  /** Back-to-back reports in use whose risk factors have no stored comparison. */
  uncompared: number;
  hasIntro: boolean;
}

export interface FeaturedCompany {
  ticker: string;
  label: string;
}

/** The companies with everything ready, the chosen ones first. */
function readyCompanies(companies: readonly FeaturedCandidate[]): FeaturedCandidate[] {
  const place = (ticker: string) => {
    const i = FIRST.indexOf(ticker);
    return i === -1 ? FIRST.length : i;
  };
  return companies
    .filter((c) => c.hasIntro && c.searchable >= 2 && c.uncompared === 0)
    .sort((a, b) => place(a.ticker) - place(b.ticker) || a.ticker.localeCompare(b.ticker));
}

export function featuredCompanies(companies: readonly FeaturedCandidate[], count = FEATURED_COUNT): FeaturedCompany[] {
  return readyCompanies(companies)
    .slice(0, count)
    .map((c) => ({ ticker: c.ticker, label: shortName(c.name, c.ticker) }));
}

/** Ready companies that don't have a button already; the ones with a button when there are no others. */
export function starterCompanies(companies: readonly FeaturedCandidate[], count = STARTER_COUNT): SearchResult[] {
  const ready = readyCompanies(companies);
  const others = ready.slice(FEATURED_COUNT);
  return (others.length > 0 ? others : ready).slice(0, count).map((c) => ({ ticker: c.ticker, name: displayName(c.name, c.ticker), loaded: true }));
}
