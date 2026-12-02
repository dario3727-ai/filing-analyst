/**
 * Prepares a stored 10-K's HTML for the in-app viewer (decisions
 * 2026-11-30). Pure. A <base> pointing at the filing's SEC folder makes its
 * relative image links (logos, charts) load from sec.gov. Scripts are
 * blocked by the route's Content-Security-Policy, not here.
 */

/**
 * The in-app link to a filing's original 10-K. One link per filing, never per
 * passage, so the browser's saved copy is reused for every citation from that
 * filing; everything that loads the 10-K must build its link here.
 */
export function filingViewUrl(filingId: number): string {
  if (!Number.isSafeInteger(filingId) || filingId <= 0) throw new Error("Invalid filing id");
  return `/api/filing?filing=${filingId}`;
}

/** The SEC folder for a filing: https://www.sec.gov/Archives/edgar/data/<cik>/<accession without dashes>/ */
export function secFolderUrl(cik: string, accessionNo: string): string {
  if (!/^\d{1,10}$/.test(cik) || !/^\d{10}-\d{2}-\d{6}$/.test(accessionNo)) throw new Error("Invalid CIK or accession number");
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accessionNo.replaceAll("-", "")}/`;
}

/** Inserts <base href> right after <head> (or at the top when there's no head), replacing any existing <base>. */
export function prepareFilingHtml(html: string, baseHref: string): string {
  const base = `<base href="${baseHref.replace(/"/g, "%22")}">`;
  const withoutBase = html.replace(/<base\b[^>]*>/gi, "");
  return /<head\b[^>]*>/i.test(withoutBase) ? withoutBase.replace(/<head\b[^>]*>/i, (head) => `${head}${base}`) : `${base}${withoutBase}`;
}

/**
 * Content-Security-Policy for the served filing: no scripts at all (filing
 * HTML is outside content), images and styles allowed, framable only by
 * this site. The viewer highlights from the parent page, not from inside.
 */
export const FILING_CSP = [
  "default-src 'none'",
  "img-src https: data:",
  "style-src 'unsafe-inline' https:",
  "font-src https: data:",
  "frame-ancestors 'self'",
].join("; ");
