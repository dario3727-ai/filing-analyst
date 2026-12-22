/**
 * POST /api/companies/IMO/text-load  { "year": 2025, "years": [2024, 2025] }
 * Downloads one fiscal year's 10-K (download → split → embed; no Claude
 * calls) for a loaded company, as part of the visitor's selection
 * (decisions 2026-12-20). The page asks for each picked year in turn.
 * Server only: it writes with the SECRET key. Off unless TEXT_LOADS_ENABLED
 * is "true"; capped per visitor and per day, and paused when storage is
 * nearly full (web-text-load.ts). Every download is logged in ingestion_runs.
 */
import { createSecretClientFromEnv, createSupabaseStore } from "@/lib/ingest/supabase-store";
import { runTextLoad } from "@/lib/ingest/text-run";
import { createSecClientFromEnv } from "@/lib/sec/client";
import { loadTenK, textLoadConfig, type TextLoadCompany, type TextLoadOutcome } from "@/lib/text-load/web-text-load";
import { createVoyageClientFromEnv } from "@/lib/voyage/client";
import { parseTicker } from "@/lib/web/filing-choices";
import { visitorKey } from "@/lib/web/visitor";

/** One 10-K: a few seconds to download, split and embed; room for a slow SEC or Voyage. */
export const maxDuration = 60;

const HTTP_STATUS: Record<TextLoadOutcome["status"], number> = {
  done: 200,
  busy: 409,
  not_found: 404,
  invalid: 400,
  disabled: 503,
  limited: 429,
  full: 507,
  failed: 502,
};

function parseBody(body: unknown): { year: number; years: number[] } | null {
  if (typeof body !== "object" || body === null) return null;
  const { year, years } = body as { year?: unknown; years?: unknown };
  const isYear = (y: unknown): y is number => Number.isInteger(y) && (y as number) >= 1993 && (y as number) <= 2100;
  if (!isYear(year) || !Array.isArray(years) || years.length > 20 || !years.every(isYear)) return null;
  return { year, years };
}

export async function POST(request: Request, { params }: { params: Promise<{ ticker: string }> }): Promise<Response> {
  const ticker = parseTicker((await params).ticker);
  const body = parseBody(await request.json().catch(() => null));
  if (ticker === undefined || body === null) {
    return Response.json({ status: "invalid", message: "Send a year and the picked years." }, { status: 400 });
  }

  const config = textLoadConfig(process.env);
  let db: ReturnType<typeof createSecretClientFromEnv>;
  let visitor: string;
  try {
    db = createSecretClientFromEnv();
    visitor = config.enabled ? visitorKey(request.headers, process.env.VISITOR_HASH_SECRET ?? "") : "";
  } catch (error) {
    console.error("text load:", error instanceof Error ? error.message : error);
    return Response.json({ status: "failed", message: "The server isn't configured yet." }, { status: 500 });
  }

  try {
    const outcome = await loadTenK(ticker, { year: body.year, selection: body.years }, {
      config,
      visitor,
      async company(t) {
        // By CIK when the SEC lists the ticker, as the page does (queries.ts loadReport).
        const sec = await db.from("sec_tickers").select("cik").eq("ticker", t).limit(1);
        if (sec.error) throw new Error(`Reading sec_tickers failed: ${sec.error.message}`);
        const cik = (sec.data?.[0] as { cik: string } | undefined)?.cik;
        const { data, error } = await db
          .from("companies")
          .select("id, ticker, cik, filings(fiscal_year, form, storage_path, status)")
          .eq(cik ? "cik" : "ticker", cik ?? t)
          .limit(1);
        if (error) throw new Error(`Reading companies failed: ${error.message}`);
        const row = data?.[0] as
          | (Omit<TextLoadCompany, "id" | "filings"> & { id: number | string; filings: (TextLoadCompany["filings"][number] & { form: string })[] })
          | undefined;
        // 20-F and 40-F text isn't read yet, so those years can't be downloaded.
        return row ? { ...row, id: Number(row.id), filings: row.filings.filter((f) => f.form === "10-K") } : null;
      },
      async runningSince(companyId) {
        const { data, error } = await db
          .from("ingestion_runs")
          .select("started_at")
          .eq("company_id", companyId)
          .eq("status", "running")
          .eq("params->>mode", "text")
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
          .eq("params->>mode", "text")
          .gte("started_at", since);
        if (v !== undefined) query = query.eq("params->>visitor", v);
        const { count, error } = await query;
        if (error) throw new Error(`Counting 10-K downloads failed: ${error.message}`);
        return count ?? 0;
      },
      async spaceUsed() {
        const { data, error } = await db.rpc("space_used");
        if (error) throw new Error(`Reading space used failed: ${error.message}`);
        const row = (data as { database_bytes: number | string; storage_bytes: number | string }[] | null)?.[0];
        if (!row) throw new Error("Reading space used returned nothing");
        return { databaseBytes: Number(row.database_bytes), storageBytes: Number(row.storage_bytes) };
      },
      async run(company, year, v) {
        // Hard caps: one document from the SEC (plus retries), a few Voyage requests.
        const sec = createSecClientFromEnv(process.env, { maxRequests: 5 });
        const voyage = createVoyageClientFromEnv(process.env, { maxRequests: 10 });
        if (!voyage) throw new Error("VOYAGE_API_KEY is not set");
        const result = await runTextLoad(
          { companyId: company.id, ticker: company.ticker, cik: company.cik, fiscalYear: year },
          { sec, store: createSupabaseStore(db), voyage, source: "web", visitor: v },
        );
        return { seconds: result.seconds };
      },
      nowMs: () => Date.now(),
    });
    return Response.json(outcome, { status: HTTP_STATUS[outcome.status] });
  } catch (error) {
    console.error("text load:", error instanceof Error ? error.message : error);
    return Response.json({ status: "failed", message: "Couldn't download this 10-K right now." }, { status: 500 });
  }
}
