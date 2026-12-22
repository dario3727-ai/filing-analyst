/**
 * One annual report's text (10-K or 20-F) for one company, as a website download (phase 2, step 3;
 * decisions 2026-12-20): download the document from the SEC → split it into
 * sections and passages → embed the passages with Voyage. The same three
 * steps as a full run (run.ts), for a single fiscal year, so each request
 * stays well inside a hosting time limit and the page can show progress.
 * A year already done is skipped at each step, so a stopped download resumes.
 * No Claude calls: "What changed" runs after all chosen years (step 4).
 */
import type { SecClient } from "../sec/client.ts";
import type { VoyageClient } from "../voyage/client.ts";
import { ingestDocuments } from "./documents-step.ts";
import { ingestEmbeddings } from "./embed-step.ts";
import { ingestParse } from "./parse-step.ts";
import type { IngestStore } from "./store.ts";
import { UnreadableReportError } from "./unreadable.ts";
import { readsText, reportName } from "../filings/forms.ts";

export interface TextLoadTarget {
  companyId: number;
  /** As stored for the company; names the file in Storage. */
  ticker: string;
  cik: string;
  fiscalYear: number;
}

export interface TextRunDeps {
  sec: SecClient;
  store: IngestStore;
  voyage: VoyageClient;
  /** "web" for the website, "cli" for scripts. */
  source: string;
  /** The HMAC key of the visitor who started it (web/visitor.ts), counted by the caps. */
  visitor?: string;
  now?: () => string;
  nowMs?: () => number;
}

export interface TextRunResult {
  runId: number;
  downloaded: boolean;
  sections: number;
  passages: number;
  embedded: number;
  voyageTokens: number;
  secRequests: number;
  seconds: number;
  warnings: string[];
}

export async function runTextLoad(target: TextLoadTarget, deps: TextRunDeps): Promise<TextRunResult> {
  const now = deps.now ?? (() => new Date().toISOString());
  const nowMs = deps.nowMs ?? Date.now;
  const started = nowMs();
  const { sec, store } = deps;
  const runId = await store.startRun(target.ticker, {
    mode: "text",
    source: deps.source,
    ...(deps.visitor ? { visitor: deps.visitor } : {}),
    year: target.fiscalYear,
  });
  const counts: Record<string, number> = {};

  try {
    const listed = (await store.getFilings(target.companyId)).filter((f) => readsText(f.form));
    const filing = listed.find((f) => f.fiscal_year === target.fiscalYear);
    if (!filing) throw new Error(`No ${reportName(listed.map((f) => f.form))} is listed for fiscal ${target.fiscalYear}`);
    const tenK = { accessionNumber: filing.accession_no, fiscalYear: filing.fiscal_year, form: filing.form, primaryDocument: filing.primary_document };
    await store.updateRun(runId, { company_id: target.companyId, step: "documents" });

    const documents = await ingestDocuments(sec, store, target.companyId, target.ticker, target.cik, [tenK]);
    counts.documents_downloaded = documents.downloaded;
    counts.sec_requests = sec.requestCount;
    if (documents.tooLarge.length > 0) throw new UnreadableReportError(filing.fiscal_year, filing.form, "too_large");
    await store.updateRun(runId, { step: "parse", counts });

    const parse = await ingestParse(store, target.companyId, [tenK]);
    counts.sections = parse.sections;
    counts.passages = parse.chunks;
    if (parse.unreadable.length > 0) throw new UnreadableReportError(filing.fiscal_year, filing.form, "no_sections");
    await store.updateRun(runId, { step: "embed", counts });

    const embed = await ingestEmbeddings(store, deps.voyage, target.companyId, [target.fiscalYear]);
    counts.passages_embedded = embed.embedded;
    counts.voyage_tokens = embed.tokens;
    counts.voyage_requests = embed.requests;
    const seconds = Math.round((nowMs() - started) / 100) / 10;
    counts.seconds = seconds;

    const warnings = [...parse.warnings, ...embed.warnings];
    await store.updateRun(runId, {
      counts,
      status: "success",
      finished_at: now(),
      ...(warnings.length > 0 ? { error: `Warnings: ${warnings.join("; ")}` } : {}),
    });
    return {
      runId,
      downloaded: documents.downloaded > 0,
      sections: parse.sections,
      passages: parse.chunks,
      embedded: embed.embedded,
      voyageTokens: embed.tokens,
      secRequests: sec.requestCount,
      seconds,
      warnings,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    counts.sec_requests = sec.requestCount;
    await store.updateRun(runId, { status: "failed", error: message, counts, finished_at: now() }).catch(() => undefined);
    throw error;
  }
}
