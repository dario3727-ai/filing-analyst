/**
 * Ingest step 2: SEC company facts → financial_facts.
 * Stores annual facts for every year available (not only the window): it's
 * one request either way and small (decision 2026-11-24). Website loads keep
 * only the concepts the profile reads (decision 2026-12-18).
 * When the SEC's file lacks the newest annual report, its figures come from
 * that filing's own XBRL file (decision 2026-12-21, xbrl-instance.ts).
 */
import { SecHttpError, type SecClient } from "../sec/client.ts";
import {
  parseCompanyFacts,
  selectAnnualFacts,
  type AnnualFact,
  type FactStats,
  type RawFact,
  type Restatement,
} from "../sec/companyfacts.ts";
import type { TenK } from "../sec/submissions.ts";
import { companyFactsUrl, filingDocumentUrl } from "../sec/urls.ts";
import { instanceFileName, parseXbrlInstance } from "../sec/xbrl-instance.ts";
import type { IngestStore } from "./store.ts";

export interface FactsStepResult {
  stats: FactStats;
  stored: number;
  firstYear: number | null;
  lastYear: number | null;
  /** A few restatements for the run summary; the full count is in stats. */
  sampleRestatements: Restatement[];
  /** The stored facts, passed on to the ratio step so it needn't read them back. */
  facts: AnnualFact[];
  /** Fiscal year whose figures came from the filing's own XBRL file, if any. */
  filledYear: number | null;
  warnings: string[];
}

/** A report's period end and its XBRL dates can differ by a few days. */
const SAME_END_MS = 7 * 86_400_000;

const endsWith = (periodEnd: string, report: TenK) => Math.abs(Date.parse(periodEnd) - Date.parse(report.periodEnd)) <= SAME_END_MS;

function covers(facts: readonly AnnualFact[], report: TenK): boolean {
  return facts.some((f) => f.periodStart !== null && endsWith(f.periodEnd, report));
}

/** One report's figures: from the database if an earlier load stored them, else its XBRL file (never downloaded twice for the website). */
async function factsFromReport(
  sec: SecClient,
  store: IngestStore,
  companyId: number,
  cik: string,
  report: TenK,
  useStored: boolean,
): Promise<RawFact[]> {
  if (useStored) {
    const stored = await store.getFactsFromFiling(companyId, report.accessionNumber);
    if (stored.some((f) => f.period_start !== null && endsWith(f.period_end, report))) {
      return stored.map((f) => ({
        concept: f.concept,
        unit: f.unit,
        start: f.period_start,
        end: f.period_end,
        value: f.value,
        accession: f.accession_no,
        form: f.form,
        filed: f.filed_at,
      }));
    }
  }
  const file = instanceFileName(report.primaryDocument);
  if (file === null) return [];
  const bytes = await sec.getBytes(filingDocumentUrl(cik, report.accessionNumber, file));
  return parseXbrlInstance(new TextDecoder().decode(bytes), { accession: report.accessionNumber, form: report.form, filed: report.filedAt });
}

export async function ingestCompanyFacts(
  sec: SecClient,
  store: IngestStore,
  companyId: number,
  cik: string,
  /** Store only these concepts (website loads, decisions 2026-12-18); all when absent. */
  onlyConcepts?: ReadonlySet<string>,
  /** The company's annual reports, oldest first; the newest is filled in when the SEC's file lacks it. */
  reports: readonly TenK[] = [],
): Promise<FactsStepResult> {
  const newest = reports.at(-1);
  let raw: RawFact[] = [];
  let skipped = 0;
  let noFile: SecHttpError | undefined;
  try {
    ({ facts: raw, skipped } = parseCompanyFacts(await sec.getJson(companyFactsUrl(cik))));
  } catch (error) {
    if (!(error instanceof SecHttpError && error.status === 404) || !newest) throw error;
    noFile = error; // no company-facts file yet; the report itself may have the figures
  }
  const ends = reports.map((r) => r.periodEnd);
  let selected = selectAnnualFacts(raw, skipped, ends);
  let filledYear: number | null = null;
  const warnings: string[] = [];
  if (newest && !covers(selected.facts, newest)) {
    // Only the newest: it repeats the years before it, so one file closes the gap.
    let reason = "its own XBRL file has no whole-company figures";
    try {
      const own = await factsFromReport(sec, store, companyId, cik, newest, onlyConcepts !== undefined);
      const filled = selectAnnualFacts([...raw, ...own], skipped, ends);
      if (covers(filled.facts, newest)) {
        selected = filled;
        filledYear = newest.fiscalYear;
      }
    } catch (error) {
      reason = error instanceof Error ? error.message : String(error); // the older years are still good
    }
    if (filledYear === null) warnings.push(`FY${newest.fiscalYear} figures missing from the SEC's company facts: ${reason}`);
  }
  if (noFile && selected.facts.length === 0) throw noFile;
  const { restatements, stats } = selected;
  const facts = onlyConcepts ? selected.facts.filter((f) => onlyConcepts.has(f.concept)) : selected.facts;

  const stored = await store.upsertFacts(
    facts.map((f) => ({
      company_id: companyId,
      concept: f.concept,
      unit: f.unit,
      value: f.value,
      period_start: f.periodStart,
      period_end: f.periodEnd,
      fiscal_year: f.fiscalYear,
      accession_no: f.accession,
      filed_at: f.filed,
      form: f.form,
    })),
  );

  const years = facts.map((f) => f.fiscalYear);
  // Show the biggest relative changes first: those are the interesting ones.
  const change = (r: Restatement) =>
    r.original.value === 0 ? Infinity : Math.abs((r.latest.value - r.original.value) / r.original.value);
  const sampleRestatements = [...restatements].sort((a, b) => change(b) - change(a)).slice(0, 3);

  return {
    stats,
    stored,
    firstYear: years.length > 0 ? Math.min(...years) : null,
    lastYear: years.length > 0 ? Math.max(...years) : null,
    sampleRestatements,
    facts,
    filledYear,
    warnings,
  };
}
