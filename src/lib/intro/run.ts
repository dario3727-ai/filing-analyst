/**
 * Writes and stores one company's intro (decisions 2026-12-23): save the
 * report if it isn't saved yet → split it and take the Business section →
 * Claude writes the paragraph → store it with its sources and cost.
 * The report's passages aren't stored or embedded here, so the filing stays
 * "downloaded": a later text download reuses the file and does the rest.
 */
import { chunkSection } from "../filings/chunks.ts";
import { parseFiling } from "../filings/sections.ts";
import { ingestDocuments } from "../ingest/documents-step.ts";
import type { IngestStore } from "../ingest/store.ts";
import type { CreateMessage } from "../qa/answer.ts";
import type { SecClient } from "../sec/client.ts";
import type { IntroRow } from "./state.ts";
import { INTRO_MODEL, writeIntro, type IntroPassage } from "./write.ts";

/** Shorter "sections" only point to another document. */
export const MIN_BUSINESS_WORDS = 300;

/** No new draft starts after this long, so the run ends inside the route's 60 seconds. */
export const DRAFTING_MS = 30_000;

/** A company_intros row to save. */
export interface NewIntroRow extends IntroRow {
  company_id: number;
  problems: string[];
  attempts: number;
  model: string | null;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
}

export interface IntroTarget {
  companyId: number;
  name: string;
  /** As stored for the company; names the file in Storage. */
  ticker: string;
  cik: string;
  filingId: number;
}

export interface IntroRunDeps {
  sec: SecClient;
  store: IngestStore;
  createMessage: CreateMessage;
  saveIntro(row: NewIntroRow): Promise<void>;
  /** "web" for the website. */
  source: string;
  visitor?: string;
  now?: () => string;
  nowMs?: () => number;
}

export type IntroRunStatus = IntroRow["status"] | "unreadable";

export async function runIntro(target: IntroTarget, deps: IntroRunDeps): Promise<{ status: IntroRunStatus; costUsd: number }> {
  const { sec, store } = deps;
  const now = deps.now ?? (() => new Date().toISOString());
  const nowMs = deps.nowMs ?? Date.now;
  const started = nowMs();
  const counts: Record<string, number> = {};
  const runId = await store.startRun(target.ticker, {
    mode: "intro",
    source: deps.source,
    ...(deps.visitor ? { visitor: deps.visitor } : {}),
    filing: target.filingId,
  });
  const finish = async (status: IntroRunStatus, cost = 0) => {
    counts.sec_requests = sec.requestCount;
    await store.updateRun(runId, { status: "success", step: status, counts, finished_at: now() });
    return { status, costUsd: cost };
  };

  try {
    await store.updateRun(runId, { company_id: target.companyId, step: "documents" });
    const filing = (await store.getFilings(target.companyId)).find((f) => f.id === target.filingId);
    if (!filing) throw new Error(`No filing ${target.filingId} for ${target.ticker}`);
    const documents = await ingestDocuments(sec, store, target.companyId, target.ticker, target.cik, [
      { accessionNumber: filing.accession_no, fiscalYear: filing.fiscal_year, primaryDocument: filing.primary_document },
    ]);
    const path = documents.documents[0]?.path;
    // Over the storage limit: ingestDocuments has marked the filing, so the page explains it.
    if (!path) return await finish("unreadable");

    await store.updateRun(runId, { step: "write" });
    const parsed = parseFiling(await store.downloadDocument(path), filing.form);
    if (parsed.sections.length === 0) {
      // As in parse-step.ts: none of the form's sections, so the text can't be searched either.
      await store.markUnreadable(filing.id);
      return await finish("unreadable");
    }
    const base = { company_id: target.companyId, filing_id: filing.id };
    const business = parsed.sections.find((s) => s.item === "1");
    if (!business || business.wordCount < MIN_BUSINESS_WORDS) {
      await deps.saveIntro({ ...base, status: "no_business", sentences: [], problems: [], attempts: 0, model: null, input_tokens: 0, output_tokens: 0, cost_usd: 0 });
      return await finish("no_business");
    }

    const passages = chunkSection(business).map((c, id): IntroPassage => ({ id, heading: c.heading, text: c.text }));
    const intro = await writeIntro({ name: target.name, ticker: target.ticker, fiscalYear: filing.fiscal_year, form: filing.form }, passages, deps.createMessage, () => nowMs() - started >= DRAFTING_MS);
    Object.assign(counts, { attempts: intro.attempts, input_tokens: intro.inputTokens, output_tokens: intro.outputTokens, cost_usd: intro.costUsd });
    await deps.saveIntro({
      ...base,
      status: intro.status,
      sentences: intro.sentences,
      problems: intro.problems,
      attempts: intro.attempts,
      model: INTRO_MODEL,
      input_tokens: intro.inputTokens,
      output_tokens: intro.outputTokens,
      cost_usd: intro.costUsd,
    });
    return await finish(intro.status, intro.costUsd);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    counts.sec_requests = sec.requestCount;
    await store.updateRun(runId, { status: "failed", error: message, counts, finished_at: now() }).catch(() => undefined);
    throw error;
  }
}
