/**
 * Ingest step 1: SEC submissions → companies and filings.
 *   ticker → CIK (company_tickers.json) → submissions (+ older pages if the
 *   window needs them) → annual reports in the window → upsert company and filings.
 */
import type { SecClient } from "../sec/client.ts";
import { formatFiscalYearEnd } from "../fiscal-year.ts";
import { olderPagesNeeded, parseFilingColumns, parseSubmissions, selectTenKs, type TenK } from "../sec/submissions.ts";
import { findCompany, parseCompanyTickers } from "../sec/tickers.ts";
import { COMPANY_TICKERS_URL, submissionsPageUrl, submissionsUrl } from "../sec/urls.ts";
import type { IngestArgs } from "./args.ts";
import { classifyNoAnnualReport, NoAnnualReportError } from "./no-annual-report.ts";
import { sectorProfileForSic } from "./sector.ts";
import type { IngestStore } from "./store.ts";

/** Hard cap on older submissions pages fetched per company. */
export const MAX_OLDER_PAGES = 3;

export interface SubmissionsStepResult {
  companyId: number;
  cik: string;
  name: string;
  sectorProfile: string;
  tenKs: TenK[];
  olderPagesFetched: number;
  warnings: string[];
}

/** "2026-03-31" → "03-31", from the newest report, for a company whose year end the SEC leaves empty (Alibaba, NetEase). */
function newestYearEnd(tenKs: readonly Pick<TenK, "periodEnd">[]): string | null {
  const newest = tenKs.map((t) => t.periodEnd).sort().at(-1);
  return newest ? newest.slice(5) : null;
}

export async function ingestSubmissions(
  sec: SecClient,
  store: IngestStore,
  args: IngestArgs,
  /** Older filing pages to fetch at most; website loads use 0 (decisions 2026-12-18). */
  maxOlderPages = MAX_OLDER_PAGES,
  /** Throw NoAnnualReportError, before storing anything, when the window has no annual report (website loads). */
  requireTenKs = false,
): Promise<SubmissionsStepResult> {
  const warnings: string[] = [];

  const company = findCompany(parseCompanyTickers(await sec.getJson(COMPANY_TICKERS_URL)), args.ticker);
  const submissions = parseSubmissions(await sec.getJson(submissionsUrl(company.cik)));

  const pages = olderPagesNeeded(submissions, args.fromYear);
  if (pages.length > maxOlderPages) {
    warnings.push(`Window needs ${pages.length} older filing pages; fetched only the newest ${maxOlderPages}`);
  }
  const filings = [...submissions.recent];
  for (const page of pages.slice(0, maxOlderPages)) {
    filings.push(...parseFilingColumns(await sec.getJson(submissionsPageUrl(page)), `SEC submissions page ${page}`));
  }

  const tenKs = selectTenKs(filings, args.fromYear, args.toYear);
  if (requireTenKs && tenKs.length === 0) {
    throw new NoAnnualReportError(classifyNoAnnualReport(filings, submissions.sic), submissions.name);
  }
  const missing: number[] = [];
  for (let y = args.fromYear; y <= args.toYear; y++) {
    if (!tenKs.some((t) => t.fiscalYear === y)) missing.push(y);
  }
  if (missing.length > 0) warnings.push(`No annual report found for fiscal year(s) ${missing.join(", ")}`);

  const sectorProfile = sectorProfileForSic(submissions.sic);
  const companyId = await store.upsertCompany({
    cik: submissions.cik,
    ticker: company.ticker,
    name: submissions.name,
    sic_code: submissions.sic,
    sector_profile: sectorProfile,
    fiscal_year_end: submissions.fiscalYearEnd === null ? newestYearEnd(tenKs) : formatFiscalYearEnd(submissions.fiscalYearEnd),
  });

  await store.upsertFilings(
    tenKs.map((t) => ({
      company_id: companyId,
      accession_no: t.accessionNumber,
      form: t.form,
      fiscal_year: t.fiscalYear,
      period_end: t.periodEnd,
      filed_at: t.filedAt,
      primary_document: t.primaryDocument,
    })),
  );

  return {
    companyId,
    cik: submissions.cik,
    name: submissions.name,
    sectorProfile,
    tenKs,
    olderPagesFetched: Math.min(pages.length, maxOlderPages),
    warnings,
  };
}
