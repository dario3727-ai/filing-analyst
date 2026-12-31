/**
 * POST /api/companies/IMO/risk-load
 * Compares the next pair of back-to-back downloaded 10-Ks' Risk Factors
 * (newest first) and has Claude Haiku summarize the changes with normal
 * calls (decisions 2026-12-20). The page calls it until `remaining` is 0.
 * Server only: it uses the SECRET and Anthropic keys. Off unless
 * TEXT_LOADS_ENABLED is "true"; capped per day (web-risk-load.ts). Each run,
 * with its actual cost, is logged in ingestion_runs.
 */
import Anthropic from "@anthropic-ai/sdk";
import { createSecretClientFromEnv, createSupabaseStore } from "@/lib/ingest/supabase-store";
import { DEV_MODEL } from "@/lib/qa/answer";
import { costUsd, runDirect } from "@/lib/risks/direct";
import { needsSummary, type RiskChangeRow } from "@/lib/risks/changes";
import { runRiskPipeline } from "@/lib/risks/pipeline";
import { supabaseRiskDeps } from "@/lib/risks/supabase-deps";
import { compareNext, comparisonCounts, type PairState, type RiskLoadOutcome } from "@/lib/text-load/web-risk-load";
import { textLoadConfig } from "@/lib/text-load/web-text-load";
import { parseTicker } from "@/lib/web/filing-choices";
import { visitorKey } from "@/lib/web/visitor";

/** One pair: about 18 summaries, 8 at a time, a few seconds each. */
// As long as STALE_RISK_RUN_MS: past it, another visitor may start the same load again.
export const maxDuration = 180;

const HTTP_STATUS: Record<RiskLoadOutcome["status"], number> = { done: 200, busy: 409, not_found: 404, disabled: 503, limited: 429, failed: 502 };

export async function POST(request: Request, { params }: { params: Promise<{ ticker: string }> }): Promise<Response> {
  const ticker = parseTicker((await params).ticker);
  if (ticker === undefined) return Response.json({ status: "not_found", message: "Unknown ticker." }, { status: 404 });

  const config = textLoadConfig(process.env);
  let db: ReturnType<typeof createSecretClientFromEnv>;
  let visitor: string;
  try {
    db = createSecretClientFromEnv();
    visitor = config.enabled ? visitorKey(request.headers, process.env.VISITOR_HASH_SECRET ?? "") : "";
    if (config.enabled && !process.env.ANTHROPIC_API_KEY?.trim()) throw new Error("ANTHROPIC_API_KEY is not set");
  } catch (error) {
    console.error("risk load:", error instanceof Error ? error.message : error);
    return Response.json({ status: "failed", message: "The server isn't configured yet." }, { status: 500 });
  }

  try {
    const outcome = await compareNext(ticker, {
      config,
      visitor,
      async company(t) {
        const sec = await db.from("sec_tickers").select("cik").eq("ticker", t).limit(1);
        if (sec.error) throw new Error(`Reading sec_tickers failed: ${sec.error.message}`);
        const cik = (sec.data?.[0] as { cik: string } | undefined)?.cik;
        const { data, error } = await db
          .from("companies")
          .select("id, name, ticker, filings(fiscal_year, form, storage_path, status)")
          .eq(cik ? "cik" : "ticker", cik ?? t)
          .limit(1);
        if (error) throw new Error(`Reading companies failed: ${error.message}`);
        const row = data?.[0] as { id: number | string; name: string; ticker: string; filings: { fiscal_year: number; form: string; storage_path: string | null; status: string }[] } | undefined;
        if (!row) return null;
        // A stored report that couldn't be split into sections has nothing to compare.
        const usable = row.filings.filter((f) => f.status === "embedded");
        return {
          id: Number(row.id),
          name: row.name,
          ticker: row.ticker,
          downloaded: usable.map((f) => f.fiscal_year),
          forms: Object.fromEntries(usable.map((f) => [f.fiscal_year, f.form])),
        };
      },
      async pairStates(companyId) {
        const [rows, runs] = await Promise.all([
          db.from("risk_changes").select("from_year, to_year, kind, summary, numbers_only").eq("company_id", companyId),
          db.from("comparison_costs").select("from_year, to_year").eq("company_id", companyId),
        ]);
        if (rows.error) throw new Error(`Reading risk changes failed: ${rows.error.message}`);
        if (runs.error) throw new Error(`Reading comparison costs failed: ${runs.error.message}`);
        const states = new Map<string, PairState>();
        const get = (from: number, to: number) => {
          const key = `${from}-${to}`;
          if (!states.has(key)) states.set(key, { fromYear: from, toYear: to, rows: 0, unsummarized: 0, compared: false });
          return states.get(key)!;
        };
        for (const r of (rows.data ?? []) as Pick<RiskChangeRow, "from_year" | "to_year" | "kind" | "summary" | "numbers_only">[]) {
          const s = get(r.from_year, r.to_year);
          s.rows++;
          if (needsSummary(r as RiskChangeRow)) s.unsummarized++;
        }
        for (const r of (runs.data ?? []) as { from_year: number; to_year: number }[]) get(r.from_year, r.to_year).compared = true;
        return [...states.values()];
      },
      async runningSince(companyId) {
        const { data, error } = await db
          .from("ingestion_runs")
          .select("started_at")
          .eq("company_id", companyId)
          .eq("status", "running")
          .eq("params->>mode", "risks")
          .order("started_at", { ascending: false })
          .limit(1);
        if (error) throw new Error(`Reading ingestion runs failed: ${error.message}`);
        return (data?.[0] as { started_at: string } | undefined)?.started_at ?? null;
      },
      async countSince(since) {
        const { count, error } = await db
          .from("ingestion_runs")
          .select("id", { count: "exact", head: true })
          .eq("params->>source", "web")
          .eq("params->>mode", "risks")
          .gte("started_at", since);
        if (error) throw new Error(`Counting comparisons failed: ${error.message}`);
        return count ?? 0;
      },
      async run(company, [fromYear, toYear], v) {
        const store = createSupabaseStore(db);
        const started = Date.now();
        const model = DEV_MODEL;
        const runId = await store.startRun(company.ticker, { mode: "risks", source: "web", ...(v ? { visitor: v } : {}), from: fromYear, to: toYear, model });
        await store.updateRun(runId, { company_id: company.id, step: "risks" });
        try {
          const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
          const result = await runRiskPipeline([{ id: company.id, name: company.name, ticker: company.ticker, years: [fromYear, toYear], ...(company.forms ? { forms: company.forms } : {}) }], {
            model,
            ...supabaseRiskDeps(db),
            runBatch: (requests) =>
              runDirect((p) => anthropic.messages.create(p), requests, {
                onError: (id, error) => console.error(`risk summary ${company.ticker} ${id}:`, error instanceof Error ? error.message : error),
              }),
          });
          const comparison = { summaries: result.summarized, reused: result.reused, failed: result.failed, costUsd: costUsd(result.usage, model) };
          const counts = comparisonCounts({ ...comparison, rows: result.rows, ...result.usage, seconds: Math.round((Date.now() - started) / 100) / 10 });
          await store.updateRun(runId, {
            counts,
            status: "success",
            finished_at: new Date().toISOString(),
            ...(result.failed > 0 ? { error: `Warnings: ${result.failed} summaries failed; retried next time` } : {}),
          });
          return comparison;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          await store.updateRun(runId, { status: "failed", error: message, finished_at: new Date().toISOString() }).catch(() => undefined);
          throw error;
        }
      },
      nowMs: () => Date.now(),
    });
    return Response.json(outcome, { status: HTTP_STATUS[outcome.status] });
  } catch (error) {
    console.error("risk load:", error instanceof Error ? error.message : error);
    return Response.json({ status: "failed", message: "Couldn't compare these reports right now." }, { status: 500 });
  }
}
