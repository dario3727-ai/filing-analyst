/**
 * GET /api/filing?filing=45
 * The original 10-K of a filing (the one a cited passage comes from), as stored in the private
 * raw-filings bucket, for the full-filing viewer (decisions 2026-11-30).
 * Server only: reading the bucket needs the secret key. The HTML is outside
 * content, so the response's Content-Security-Policy allows no scripts and
 * only this site may frame it. Keyed by filing, not passage, so the browser
 * keeps one copy per 10-K for every citation from it (decisions 2026-12-02).
 */
import { createClient } from "@supabase/supabase-js";
import { decodeFiling } from "@/lib/filings/blocks";
import { FILING_CSP, prepareFilingHtml, secFolderUrl, streamText } from "@/lib/web/filing-html";
import { parsePassageId } from "@/lib/web/section";

const RAW_FILINGS_BUCKET = "raw-filings";

function text(status: number, message: string): Response {
  return new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export async function GET(request: Request): Promise<Response> {
  const filingId = parsePassageId(new URL(request.url).searchParams.get("filing"));
  if (filingId === undefined) return text(400, "filing must be a filing id.");

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return text(500, "The server isn't configured yet.");
  const db = createClient(url, secret, { auth: { persistSession: false } });

  try {
    const { data: filing, error: filingError } = await db
      .from("filings")
      .select("storage_path, accession_no, companies(cik)")
      .eq("id", filingId)
      .maybeSingle();
    if (filingError) throw new Error(filingError.message);
    if (!filing) return text(404, "No such filing.");
    // Untyped supabase-js row; the select above names these columns.
    const f = filing as unknown as { storage_path: string | null; accession_no: string; companies: { cik: string } };
    if (!f.storage_path) return text(404, "This filing hasn't been downloaded.");

    const { data: file, error: dlError } = await db.storage.from(RAW_FILINGS_BUCKET).download(f.storage_path);
    if (dlError || !file) throw new Error(dlError?.message ?? "no data");
    const html = prepareFilingHtml(decodeFiling(new Uint8Array(await file.arrayBuffer())), secFolderUrl(f.companies.cik, f.accession_no));

    return new Response(streamText(html), {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": FILING_CSP,
        "X-Content-Type-Options": "nosniff",
        // A filed 10-K never changes: let the browser keep it for a week without asking again.
        "Cache-Control": "private, max-age=604800, immutable",
      },
    });
  } catch (error) {
    console.error("filing:", error instanceof Error ? error.message : error);
    return text(500, "Couldn't load this filing.");
  }
}
