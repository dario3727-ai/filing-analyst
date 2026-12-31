/**
 * POST /api/companies/AAPL/load
 * Loads a company's numbers from the SEC (numbers-only run: 3 to 7 SEC
 * requests, no AI) when its page is first visited (decisions 2026-12-18).
 * Server only: it writes with the SECRET key, which never reaches the browser.
 * Answers { status: "loaded" | "loading" | ... }; see web-load.ts. Switched
 * off unless WEB_LOADS_ENABLED is "true", and capped per visitor (an HMAC of
 * the IP, never the IP) and per day; every load is logged in ingestion_runs.
 */
import { createSupabaseStore, createSecretClientFromEnv } from "@/lib/ingest/supabase-store";
import { NO_ANNUAL_REPORT, noAnnualReportFromRunError } from "@/lib/ingest/no-annual-report";
import { runNumbersIngest } from "@/lib/ingest/numbers-run";
import { loadCompanyNumbers, webLoadConfig, type LastRun, type LoadOutcome } from "@/lib/ingest/web-load";
import { createSecClientFromEnv } from "@/lib/sec/client";
import { isNearlyFull, readSpaceUsed } from "@/lib/space";
import { textLoadConfig } from "@/lib/text-load/web-text-load";
import { parseTicker } from "@/lib/web/filing-choices";
import { visitorKey } from "@/lib/web/visitor";

/** Usually about 10 seconds. As long as STALE_RUN_MS (web-load.ts): after that another visitor may start the load again. */
export const maxDuration = 120;

const HTTP_STATUS: Record<LoadOutcome["status"], number> = {
  loaded: 200,
  refreshed: 200,
  loading: 202,
  not_found: 404,
  disabled: 503,
  limited: 429,
  full: 507,
  no_data: 422,
  failed: 502,
};

export async function POST(request: Request, { params }: { params: Promise<{ ticker: string }> }): Promise<Response> {
  const ticker = parseTicker((await params).ticker);
  if (ticker === undefined) return Response.json({ status: "not_found" }, { status: 404 });

  const config = webLoadConfig(process.env);
  let db: ReturnType<typeof createSecretClientFromEnv>;
  let visitor: string;
  try {
    db = createSecretClientFromEnv();
    // Only needed when loading is on; "off" must work even without the secret.
    visitor = config.enabled ? visitorKey(request.headers, process.env.VISITOR_HASH_SECRET ?? "") : "";
  } catch (error) {
    console.error("company load:", error instanceof Error ? error.message : error);
    return Response.json({ status: "failed", message: "The server isn't configured yet." }, { status: 500 });
  }

  const exists = async (table: "sec_tickers") => {
    const { data, error } = await db.from(table).select("ticker").eq("ticker", ticker).limit(1);
    if (error) throw new Error(`Reading ${table} failed: ${error.message}`);
    return (data ?? []).length > 0;
  };

  try {
    const outcome = await loadCompanyNumbers(ticker, {
      config,
      visitor,
      async numbersUpdatedAt(t) {
        // By CIK when the SEC lists the ticker, as the page does (queries.ts loadReport).
        const sec = await db.from("sec_tickers").select("cik").eq("ticker", t).limit(1);
        if (sec.error) throw new Error(`Reading sec_tickers failed: ${sec.error.message}`);
        const cik = (sec.data?.[0] as { cik: string } | undefined)?.cik;
        const { data, error } = await db
          .from("companies")
          .select("id")
          .eq(cik ? "cik" : "ticker", cik ?? t)
          .limit(1);
        if (error) throw new Error(`Reading companies failed: ${error.message}`);
        const id = (data?.[0] as { id: number } | undefined)?.id;
        if (id === undefined) return undefined;
        const newest = await db.from("ratios").select("computed_at").eq("company_id", id).order("computed_at", { ascending: false }).limit(1);
        if (newest.error) throw new Error(`Reading ratios failed: ${newest.error.message}`);
        return (newest.data?.[0] as { computed_at: string } | undefined)?.computed_at ?? null;
      },
      async lastRun(t) {
        const { data, error } = await db
          .from("ingestion_runs")
          .select("status, error")
          .eq("ticker", t)
          .eq("params->>mode", "numbers")
          .order("started_at", { ascending: false })
          .limit(1);
        if (error) throw new Error(`Reading ingestion runs failed: ${error.message}`);
        return (data?.[0] as LastRun | undefined) ?? null;
      },
      inSecList: () => exists("sec_tickers"),
      async knownNoAnnualReport(t) {
        const since = new Date(Date.now() - 30 * 24 * 60 * 60_000).toISOString();
        const { data, error } = await db
          .from("ingestion_runs")
          .select("error")
          .eq("ticker", t)
          .eq("status", "failed")
          .like("error", `${NO_ANNUAL_REPORT}:%`)
          .gte("started_at", since)
          .order("started_at", { ascending: false })
          .limit(1);
        if (error) throw new Error(`Reading ingestion runs failed: ${error.message}`);
        return noAnnualReportFromRunError((data?.[0] as { error: string | null } | undefined)?.error ?? null);
      },
      async runningSince(t) {
        const { data, error } = await db
          .from("ingestion_runs")
          .select("started_at")
          .eq("ticker", t)
          .eq("status", "running")
          .order("started_at", { ascending: false })
          .limit(1);
        if (error) throw new Error(`Reading ingestion runs failed: ${error.message}`);
        return (data?.[0] as { started_at: string } | undefined)?.started_at ?? null;
      },
      async countLoadsSince(since, v) {
        let query = db
          .from("ingestion_runs")
          .select("id", { count: "exact", head: true })
          .eq("params->>source", "web")
          .eq("params->>mode", "numbers")
          .gte("started_at", since);
        if (v !== undefined) query = query.eq("params->>visitor", v);
        const { count, error } = await query;
        if (error) throw new Error(`Counting website loads failed: ${error.message}`);
        return count ?? 0;
      },
      nearlyFull: async () => isNearlyFull(await readSpaceUsed(db), textLoadConfig(process.env)),
      async run(t, v, reason) {
        // Hard cap: ticker list, submissions and up to 3 older pages, company facts and at most one filing's XBRL file, plus retries.
        const sec = createSecClientFromEnv(process.env, { maxRequests: 10 });
        await runNumbersIngest(t, new Date().getFullYear(), { sec, store: createSupabaseStore(db), source: "web", visitor: v, reason });
      },
      nowMs: () => Date.now(),
    });
    return Response.json(outcome, { status: HTTP_STATUS[outcome.status] });
  } catch (error) {
    console.error("company load:", error instanceof Error ? error.message : error);
    return Response.json({ status: "failed", message: "Couldn't load this company right now." }, { status: 500 });
  }
}
