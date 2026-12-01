/**
 * GET /api/filing?passage=123
 * The original 10-K a cited passage comes from, as stored in the private
 * raw-filings bucket, for the full-filing viewer (decisions 2026-11-30).
 * Server only: reading the bucket needs the secret key. The HTML is outside
 * content, so the response's Content-Security-Policy allows no scripts and
 * only this site may frame it.
 */
import { createClient } from "@supabase/supabase-js";
import { decodeFiling } from "@/lib/filings/blocks";
import { FILING_CSP, prepareFilingHtml, secFolderUrl } from "@/lib/web/filing-html";
import { parsePassageId } from "@/lib/web/section";

const RAW_FILINGS_BUCKET = "raw-filings";

function text(status: number, message: string): Response {
  return new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export async function GET(request: Request): Promise<Response> {
  const passageId = parsePassageId(new URL(request.url).searchParams.get("passage"));
  if (passageId === undefined) return text(400, "passage must be a passage id.");

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return text(500, "The server isn't configured yet.");
  const db = createClient(url, secret, { auth: { persistSession: false } });

  try {
    const { data: chunk, error } = await db.from("chunks").select("filing_id").eq("id", passageId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!chunk) return text(404, "No such passage. It may have been replaced when the filing was re-parsed.");

    const { data: filing, error: filingError } = await db
      .from("filings")
      .select("storage_path, accession_no, companies(cik)")
      .eq("id", (chunk as { filing_id: number }).filing_id)
      .single();
    if (filingError) throw new Error(filingError.message);
    // Untyped supabase-js row; the select above names these columns.
    const f = filing as unknown as { storage_path: string | null; accession_no: string; companies: { cik: string } };
    if (!f.storage_path) return text(404, "This filing hasn't been downloaded.");

    const { data: file, error: dlError } = await db.storage.from(RAW_FILINGS_BUCKET).download(f.storage_path);
    if (dlError || !file) throw new Error(dlError?.message ?? "no data");
    const html = prepareFilingHtml(decodeFiling(new Uint8Array(await file.arrayBuffer())), secFolderUrl(f.companies.cik, f.accession_no));

    return new Response(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": FILING_CSP,
        "X-Content-Type-Options": "nosniff",
        // A filed 10-K never changes: let the browser keep it for a day.
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch (error) {
    console.error("filing:", error instanceof Error ? error.message : error);
    return text(500, "Couldn't load this filing.");
  }
}
