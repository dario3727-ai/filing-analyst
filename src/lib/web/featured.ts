/**
 * The companies offered as buttons under the landing page's search box: ones
 * where everything is ready (an intro, and at least two years of searchable
 * reports, all compared), so a click never leads to a wait. Pure.
 */
import { shortName } from "./company-name.ts";

export const FEATURED_COUNT = 6;
/** Offered on the loading screen, to look at while waiting. */
export const WAITING_COUNT = 5;
/** Shown first when ready; the rest fill any free places by ticker. */
const FIRST = ["PLTR", "NVDA", "WMT", "COST", "KR", "FIVE"];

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

export function featuredCompanies(companies: readonly FeaturedCandidate[], count = FEATURED_COUNT): FeaturedCompany[] {
  const place = (ticker: string) => {
    const i = FIRST.indexOf(ticker);
    return i === -1 ? FIRST.length : i;
  };
  return companies
    .filter((c) => c.hasIntro && c.searchable >= 2 && c.uncompared === 0)
    .sort((a, b) => place(a.ticker) - place(b.ticker) || a.ticker.localeCompare(b.ticker))
    .slice(0, count)
    .map((c) => ({ ticker: c.ticker, label: shortName(c.name, c.ticker) }));
}
