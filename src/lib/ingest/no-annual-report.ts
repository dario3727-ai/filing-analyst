/**
 * Companies the SEC lists that have no 10-K to read (decisions 2026-12-19):
 * funds and trusts (SPY files N-CSR and N-CEN), foreign companies (TSM and
 * BABA file a 20-F, Canadian companies often a 40-F) and companies with no
 * 10-K in the last 10 years. A website load stops before storing anything
 * and says which, instead of showing an empty page.
 */
import type { FilingRecord } from "../sec/submissions.ts";

export type NoAnnualReportKind = "foreign" | "fund" | "none";

/** Written before the message in ingestion_runs.error, so the server can recognise it later. */
export const NO_ANNUAL_REPORT = "no_annual_report";

export class NoAnnualReportError extends Error {
  // A plain field, not a constructor parameter property: Node runs the scripts
  // by stripping types, which can't handle parameter properties.
  readonly kind: NoAnnualReportKind;

  constructor(kind: NoAnnualReportKind, name: string) {
    super(noAnnualReportMessage(kind, name));
    this.name = "NoAnnualReportError";
    this.kind = kind;
  }
}

const FOREIGN_FORMS = /^(20-F|40-F)/;
// Investment company forms: shareholder reports, census, portfolio holdings, prospectuses.
const FUND_FORMS = /^(N-CSR|N-CEN|NPORT|N-PORT|N-1A|N-2|485|497|24F-2)/;

/** Why a company has no 10-K: from the forms it does file, and its industry code (funds have none). */
export function classifyNoAnnualReport(filings: readonly FilingRecord[], sic: string | null): NoAnnualReportKind {
  if (filings.some((f) => FOREIGN_FORMS.test(f.form))) return "foreign";
  if (sic === null || filings.some((f) => FUND_FORMS.test(f.form))) return "fund";
  return "none";
}

export function noAnnualReportMessage(kind: NoAnnualReportKind, name: string): string {
  switch (kind) {
    case "foreign":
      return `${name} is a foreign company: it files its annual report on Form 20-F or 40-F, not a 10-K. Filer reads 10-Ks only for now.`;
    case "fund":
      return `${name} is a fund or trust: it doesn't file 10-K annual reports, so there are no company financials to show.`;
    case "none":
      return `${name} hasn't filed a 10-K annual report in the last 10 years, so there are no numbers to show.`;
  }
}

/** The message from a stored run error written by numbers-run.ts, or null for any other error. */
export function noAnnualReportFromRunError(error: string | null): string | null {
  const prefix = `${NO_ANNUAL_REPORT}: `;
  return error?.startsWith(prefix) ? error.slice(prefix.length) : null;
}
