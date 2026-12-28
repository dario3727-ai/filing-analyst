/**
 * A numbers-only ingest run, for loading a company from the website (phase 1,
 * step 3; decisions 2026-12-18). Steps 1–4 of the full run: submissions
 * (records the company's recent 10-Ks without downloading them) → company
 * facts (only the concepts its profile reads) → ratios → red flags.
 * Works for 10-K, 20-F and 40-F filers (decisions 2026-12-21).
 * No 10-K downloads, no parsing, no embeddings, no AI: 3 to 7 SEC requests
 * and a few seconds. Logged in ingestion_runs like a full run.
 */
import { NO_ANNUAL_REPORT, NoAnnualReportError } from "./no-annual-report.ts";
import { conceptsUsedBy } from "../../metrics/engine.ts";
import { getProfile } from "../../metrics/profiles/index.ts";
import { genericProfile } from "../../metrics/profiles/generic.ts";
import { ingestCompanyFacts } from "./facts-step.ts";
import { ingestRatios } from "./ratios-step.ts";
import { ingestRedFlags } from "./red-flags-step.ts";
import type { IngestDeps } from "./run.ts";
import { ingestSubmissions } from "./submissions-step.ts";

/**
 * 10-Ks recorded (not downloaded) for a website load: those of the latest 10
 * fiscal years on the SEC's first page of filings and up to 3 older pages.
 * The numbers don't need them; the year tiles offer them (decisions 2026-12-27).
 */
export const WEB_LOAD_YEARS = 10;

export interface NumbersRunResult {
  runId: number;
  companyId: number;
  name: string;
  profile: string;
  tenKs: number;
  facts: number;
  ratios: number;
  redFlags: number;
  secRequests: number;
}

export async function runNumbersIngest(
  ticker: string,
  currentYear: number,
  /** `visitor`: the HMAC key of whoever started a website load (visitor.ts), counted by the caps. */
  deps: Omit<IngestDeps, "voyage"> & { source: string; visitor?: string; reason?: string },
): Promise<NumbersRunResult> {
  const now = deps.now ?? (() => new Date().toISOString());
  const { sec, store } = deps;
  const fromYear = currentYear - WEB_LOAD_YEARS + 1;
  const runId = await store.startRun(ticker, {
    mode: "numbers",
    source: deps.source,
    ...(deps.visitor ? { visitor: deps.visitor } : {}),
    ...(deps.reason ? { reason: deps.reason } : {}),
    from: fromYear,
    to: currentYear,
  });
  const counts: Record<string, number> = {};

  try {
    const submissions = await ingestSubmissions(sec, store, { ticker, fromYear, toYear: currentYear }, true);
    counts.filings = submissions.tenKs.length;
    await store.updateRun(runId, { company_id: submissions.companyId, step: "submissions", counts });

    const profile = getProfile(submissions.sectorProfile) ?? genericProfile;
    const facts = await ingestCompanyFacts(sec, store, submissions.companyId, submissions.cik, conceptsUsedBy(profile), submissions.tenKs);
    counts.facts = facts.stored;
    counts.facts_reported = facts.stats.annualReported;
    if (facts.filledYear !== null) counts.filled_from_filing = facts.filledYear;
    counts.sec_requests = sec.requestCount;
    await store.updateRun(runId, { step: "company_facts", counts });

    const ratios = await ingestRatios(store, submissions.companyId, submissions.sectorProfile, facts.facts, now);
    counts.ratios = ratios.stored;
    counts.ratios_ok = ratios.ok;
    await store.updateRun(runId, { step: "ratios", counts });

    const warnings = [...submissions.warnings, ...facts.warnings];
    const redFlags = await ingestRedFlags(store, submissions.companyId, ratios.profileUsed, facts.facts, ratios.results);
    counts.red_flags = redFlags.stored;
    await store.updateRun(runId, {
      step: "red_flags",
      counts,
      status: "success",
      finished_at: now(),
      ...(warnings.length > 0 ? { error: `Warnings: ${warnings.join("; ")}` } : {}),
    });

    return {
      runId,
      companyId: submissions.companyId,
      name: submissions.name,
      profile: ratios.profile,
      tenKs: submissions.tenKs.length,
      facts: facts.stored,
      ratios: ratios.stored,
      redFlags: redFlags.stored,
      secRequests: sec.requestCount,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    counts.sec_requests = sec.requestCount;
    // Marked so the website can repeat the explanation without asking the SEC again.
    const stored = error instanceof NoAnnualReportError ? `${NO_ANNUAL_REPORT}: ${message}` : message;
    await store.updateRun(runId, { status: "failed", error: stored, counts, finished_at: now() }).catch(() => undefined);
    throw error;
  }
}
