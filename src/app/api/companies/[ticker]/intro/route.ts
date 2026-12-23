/**
 * POST /api/companies/DE/intro
 * Writes the company's intro from its newest annual report when there isn't
 * one yet (decisions 2026-12-23): saves the report if needed, then a few
 * Claude calls (intro/write.ts). Asked by the page in the browser, so crawlers don't
 * trigger it. Server only: it writes with the SECRET key. Off unless
 * INTROS_ENABLED is "true"; capped per visitor and per day (web-intro-load.ts).
 */
import Anthropic from "@anthropic-ai/sdk";
import { createSecretClientFromEnv, createSupabaseStore } from "@/lib/ingest/supabase-store";
import { runIntro } from "@/lib/intro/run";
import { introConfig, loadIntro, type IntroCompanyRow, type IntroOutcome } from "@/lib/intro/web-intro-load";
import { createSecClientFromEnv } from "@/lib/sec/client";
import { parseTicker } from "@/lib/web/filing-choices";
import { visitorKey } from "@/lib/web/visitor";

/** One report from the SEC, then at most three drafts of a few seconds, each checked. */
export const maxDuration = 60;

const HTTP_STATUS: Record<IntroOutcome["status"], number> = {
  done: 200,
  busy: 202,
  not_found: 404,
  disabled: 503,
  limited: 429,
  full: 507,
  failed: 502,
};

export async function POST(request: Request, { params }: { params: Promise<{ ticker: string }> }): Promise<Response> {
  const ticker = parseTicker((await params).ticker);
  if (ticker === undefined) return Response.json({ status: "not_found", message: "Not a ticker." }, { status: 404 });

  const config = introConfig(process.env);
  let db: ReturnType<typeof createSecretClientFromEnv>;
  let visitor: string;
  try {
    db = createSecretClientFromEnv();
    visitor = config.enabled ? visitorKey(request.headers, process.env.VISITOR_HASH_SECRET ?? "") : "";
  } catch (error) {
    console.error("intro:", error instanceof Error ? error.message : error);
    return Response.json({ status: "failed", message: "The server isn't configured yet." }, { status: 500 });
  }

  try {
    const outcome = await loadIntro(ticker, {
      config,
      visitor,
      async company(t) {
        // By CIK when the SEC lists the ticker, as the page does (queries.ts loadReport).
        const sec = await db.from("sec_tickers").select("cik").eq("ticker", t).limit(1);
        if (sec.error) throw new Error(`Reading sec_tickers failed: ${sec.error.message}`);
        const cik = (sec.data?.[0] as { cik: string } | undefined)?.cik;
        const { data, error } = await db
          .from("companies")
          .select("id, name, ticker, cik, filings(id, fiscal_year, form, status), company_intros(filing_id, status, sentences)")
          .eq(cik ? "cik" : "ticker", cik ?? t)
          .limit(1);
        if (error) throw new Error(`Reading companies failed: ${error.message}`);
        // Untyped supabase-js row; the select above names exactly these columns.
        const row = data?.[0] as unknown as (Omit<IntroCompanyRow, "intros"> & { company_intros: IntroCompanyRow["intros"] }) | undefined;
        return row ? { id: Number(row.id), name: row.name, ticker: row.ticker, cik: row.cik, filings: row.filings, intros: row.company_intros } : null;
      },
      async runningSince(companyId) {
        const { data, error } = await db
          .from("ingestion_runs")
          .select("started_at")
          .eq("company_id", companyId)
          .eq("status", "running")
          .eq("params->>mode", "intro")
          .order("started_at", { ascending: false })
          .limit(1);
        if (error) throw new Error(`Reading ingestion runs failed: ${error.message}`);
        return (data?.[0] as { started_at: string } | undefined)?.started_at ?? null;
      },
      async countSince(since, v) {
        let query = db
          .from("ingestion_runs")
          .select("id", { count: "exact", head: true })
          .eq("params->>source", "web")
          .eq("params->>mode", "intro")
          .gte("started_at", since);
        if (v !== undefined) query = query.eq("params->>visitor", v);
        const { count, error } = await query;
        if (error) throw new Error(`Counting introductions failed: ${error.message}`);
        return count ?? 0;
      },
      async spaceUsed() {
        const { data, error } = await db.rpc("space_used");
        if (error) throw new Error(`Reading space used failed: ${error.message}`);
        const row = (data as { database_bytes: number | string; storage_bytes: number | string }[] | null)?.[0];
        if (!row) throw new Error("Reading space used returned nothing");
        return { databaseBytes: Number(row.database_bytes), storageBytes: Number(row.storage_bytes) };
      },
      async run(company, filingId, v) {
        if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");
        const anthropic = new Anthropic({ maxRetries: 1, timeout: 25_000 });
        await runIntro(
          { companyId: company.id, name: company.name, ticker: company.ticker, cik: company.cik, filingId },
          {
            // Hard cap: one document from the SEC, plus retries.
            sec: createSecClientFromEnv(process.env, { maxRequests: 5 }),
            store: createSupabaseStore(db),
            createMessage: (p) => anthropic.beta.messages.create(p),
            async saveIntro(row) {
              const saved = await db.from("company_intros").upsert(row, { onConflict: "filing_id" });
              if (saved.error) throw new Error(`Saving the introduction failed: ${saved.error.message}`);
            },
            source: "web",
            visitor: v,
          },
        );
      },
      nowMs: () => Date.now(),
    });
    return Response.json(outcome, { status: HTTP_STATUS[outcome.status] });
  } catch (error) {
    console.error("intro:", error instanceof Error ? error.message : error);
    return Response.json({ status: "failed", message: "Couldn't write an introduction right now." }, { status: 500 });
  }
}
