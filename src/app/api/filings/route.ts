/**
 * GET /api/filings?ticker=TGT
 * A company's downloaded 10-Ks (id, fiscal year, form), newest first, for
 * the 10-K panel's year picker (decisions 2026-12-02). Public data, read
 * with the publishable (read-only) key.
 */
import { createClient } from "@supabase/supabase-js";
import { loadFilingChoices, parseTicker } from "@/lib/web/filing-choices";

export async function GET(request: Request): Promise<Response> {
  const ticker = parseTicker(new URL(request.url).searchParams.get("ticker"));
  if (ticker === undefined) return Response.json({ error: "ticker must be a ticker symbol." }, { status: 400 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return Response.json({ error: "The server isn't configured yet." }, { status: 500 });

  try {
    const choices = await loadFilingChoices(createClient(url, key, { auth: { persistSession: false } }), ticker);
    if (!choices) return Response.json({ error: "No such company." }, { status: 404 });
    // A new download changes the list, so the browser keeps it only briefly.
    return Response.json(choices, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (error) {
    console.error("filings:", error instanceof Error ? error.message : error);
    return Response.json({ error: "Couldn't load this company's 10-Ks." }, { status: 500 });
  }
}
