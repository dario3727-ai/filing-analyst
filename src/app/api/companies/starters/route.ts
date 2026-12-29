/**
 * GET /api/companies/starters
 * A few companies whose pages are ready, listed when the landing page's search
 * box is clicked before anything is typed (decisions 2026-12-29).
 */
import { connection } from "next/server";
import { starterCompanies } from "@/lib/web/featured";
import { listFeaturedCandidates } from "@/lib/web/queries";

export async function GET(): Promise<Response> {
  // Read when asked, not once at build time.
  await connection();
  try {
    const results = starterCompanies(await listFeaturedCandidates());
    return Response.json({ results }, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (error) {
    console.error("starter companies:", error instanceof Error ? error.message : error);
    return Response.json({ error: "The list isn't available right now." }, { status: 500 });
  }
}
