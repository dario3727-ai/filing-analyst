/**
 * GET /api/companies/search?q=target
 * Up to 8 companies from every SEC ticker, best match first, each marked
 * loaded or not (decisions 2026-12-18). Public data, read with the
 * publishable (read-only) key.
 */
import { createClient } from "@supabase/supabase-js";
import { cleanSearchQuery, searchCompanies } from "@/lib/web/company-search";

export async function GET(request: Request): Promise<Response> {
  const query = cleanSearchQuery(new URL(request.url).searchParams.get("q"));
  if (query === undefined) return Response.json({ results: [] });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return Response.json({ error: "The server isn't configured yet." }, { status: 500 });

  try {
    const results = await searchCompanies(createClient(url, key, { auth: { persistSession: false } }), query);
    // Loading a company changes its "loaded" mark, so results are kept only briefly.
    return Response.json({ results }, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (error) {
    console.error("company search:", error instanceof Error ? error.message : error);
    return Response.json({ error: "Search isn't working right now." }, { status: 500 });
  }
}
