/**
 * A company's downloaded 10-Ks, for the 10-K panel's year picker
 * (decisions 2026-12-02). Public data, read with the read-only key.
 * `toFilingChoices` and `parseTicker` are pure; `loadFilingChoices` reads.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export interface FilingChoice {
  id: number;
  fiscalYear: number;
  form: string;
}

export interface FilingChoices {
  ticker: string;
  companyName: string;
  /** Downloaded 10-Ks only, newest first. */
  filings: FilingChoice[];
}

/** "tgt" → "TGT"; anything that doesn't look like a ticker → undefined. */
export function parseTicker(value: string | null): string | undefined {
  if (value === null) return undefined;
  const t = value.trim().toUpperCase();
  return /^[A-Z][A-Z0-9.-]{0,9}$/.test(t) ? t : undefined;
}

export function toFilingChoices(
  company: { ticker: string; name: string },
  rows: { id: number | string; fiscal_year: number; form: string; storage_path: string | null }[],
): FilingChoices {
  return {
    ticker: company.ticker,
    companyName: company.name,
    filings: rows
      .filter((r) => r.storage_path !== null)
      .map((r) => ({ id: Number(r.id), fiscalYear: r.fiscal_year, form: r.form }))
      .sort((a, b) => b.fiscalYear - a.fiscalYear),
  };
}

/** "TARGET CORP FY2025 10-K" */
export function filingLabel(companyName: string, f: Pick<FilingChoice, "fiscalYear" | "form">): string {
  return `${companyName} FY${f.fiscalYear} ${f.form}`;
}

/** The company's downloaded 10-Ks; null when there's no such company. */
export async function loadFilingChoices(db: SupabaseClient, ticker: string): Promise<FilingChoices | null> {
  const { data: company, error } = await db.from("companies").select("id, ticker, name").eq("ticker", ticker).maybeSingle();
  if (error) throw new Error(`Reading company failed: ${error.message}`);
  if (!company) return null;
  const c = company as { id: number; ticker: string; name: string };
  const { data: rows, error: rowsError } = await db
    .from("filings")
    .select("id, fiscal_year, form, storage_path")
    .eq("company_id", c.id)
    .order("fiscal_year", { ascending: false })
    .limit(100);
  if (rowsError) throw new Error(`Reading filings failed: ${rowsError.message}`);
  // Untyped supabase-js rows; the select above names exactly these columns.
  return toFilingChoices(c, (rows ?? []) as unknown as Parameters<typeof toFilingChoices>[1]);
}

/** The company whose page an address is: "/company/tgt" → "TGT"; null anywhere else. */
export function companyInPath(pathname: string): string | null {
  return parseTicker(/^\/company\/([^/]+)/.exec(pathname)?.[1] ?? null) ?? null;
}
