/**
 * GET /api/companies/starters
 * Well-known companies, listed when the landing page's search box is clicked
 * before anything is typed (decisions 2026-12-29). Public data, read with the
 * publishable (read-only) key.
 */
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { starterCompanies } from "@/lib/web/starters";

export async function GET(): Promise<Response> {
  // Read when asked, not once at build time.
  await connection();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return Response.json({ error: "The server isn't configured yet." }, { status: 500 });

  try {
    const results = await starterCompanies(createClient(url, key, { auth: { persistSession: false } }));
    // Loading a company changes its "loaded" mark, so the list is kept only briefly.
    return Response.json({ results }, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (error) {
    console.error("starter companies:", error instanceof Error ? error.message : error);
    return Response.json({ error: "The list isn't available right now." }, { status: 500 });
  }
}
