/**
 * POST /api/companies/AAPL/load
 * Loads a company's numbers from the SEC (numbers-only run: about 3 SEC
 * requests, no AI) when its page is first visited (decisions 2026-12-18).
 * Server only: it writes with the SECRET key, which never reaches the browser.
 * Answers { status: "loaded" | "loading" | ... }; see web-load.ts.
 * Not yet capped per visitor or per day: step 4 adds that before deploying.
 */
import { createSupabaseStore, createSecretClientFromEnv } from "@/lib/ingest/supabase-store";
import { runNumbersIngest } from "@/lib/ingest/numbers-run";
import { loadCompanyNumbers, type LoadOutcome } from "@/lib/ingest/web-load";
import { createSecClientFromEnv } from "@/lib/sec/client";
import { parseTicker } from "@/lib/web/filing-choices";

const HTTP_STATUS: Record<LoadOutcome["status"], number> = {
  loaded: 200,
  loading: 202,
  not_found: 404,
  no_data: 422,
  failed: 502,
};

export async function POST(_request: Request, { params }: { params: Promise<{ ticker: string }> }): Promise<Response> {
  const ticker = parseTicker((await params).ticker);
  if (ticker === undefined) return Response.json({ status: "not_found" }, { status: 404 });

  let db: ReturnType<typeof createSecretClientFromEnv>;
  try {
    db = createSecretClientFromEnv();
  } catch (error) {
    console.error("company load:", error instanceof Error ? error.message : error);
    return Response.json({ status: "failed", message: "The server isn't configured yet." }, { status: 500 });
  }

  const exists = async (table: "companies" | "sec_tickers") => {
    const { data, error } = await db.from(table).select("ticker").eq("ticker", ticker).limit(1);
    if (error) throw new Error(`Reading ${table} failed: ${error.message}`);
    return (data ?? []).length > 0;
  };

  try {
    const outcome = await loadCompanyNumbers(ticker, {
      isLoaded: () => exists("companies"),
      inSecList: () => exists("sec_tickers"),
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
      async run(t) {
        // Hard cap: ticker list, submissions and company facts, plus retries.
        const sec = createSecClientFromEnv(process.env, { maxRequests: 10 });
        await runNumbersIngest(t, new Date().getFullYear(), { sec, store: createSupabaseStore(db), source: "web" });
      },
      nowMs: () => Date.now(),
    });
    return Response.json(outcome, { status: HTTP_STATUS[outcome.status] });
  } catch (error) {
    console.error("company load:", error instanceof Error ? error.message : error);
    return Response.json({ status: "failed", message: "Couldn't load this company right now." }, { status: 500 });
  }
}
