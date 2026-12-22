/**
 * The pipeline's Supabase lookups (pipeline.ts RiskPipelineDeps), shared by
 * `npm run risks` and the website's comparisons. Needs the SECRET key client:
 * it reads raw filings from Storage and replaces risk_changes rows.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseFiling } from "../filings/sections.ts";
import type { RiskChangeRow } from "./changes.ts";
import type { RiskPipelineDeps, StoredSummary } from "./pipeline.ts";
import { splitRisks } from "./split.ts";

export function supabaseRiskDeps(db: SupabaseClient): Pick<RiskPipelineDeps, "loadRisks" | "storedSummaries" | "replaceRows"> {
  return {
    async loadRisks(ticker, year) {
      const path = `${ticker}/${year}.htm`;
      const { data: file, error } = await db.storage.from("raw-filings").download(path);
      if (error || !file) throw new Error(`Download ${path} failed: ${error?.message ?? "no data"}`);
      // The form decides which headings the parser looks for.
      const filing = await db.from("filings").select("form").eq("storage_path", path).limit(1);
      if (filing.error) throw new Error(`Reading the form of ${path} failed: ${filing.error.message}`);
      const form = (filing.data?.[0] as { form: string } | undefined)?.form;
      const section = parseFiling(new Uint8Array(await file.arrayBuffer()), form).sections.find((s) => s.item === "1A");
      return section ? splitRisks(section.blocks) : [];
    },
    async storedSummaries(companyId) {
      const { data: rows, error } = await db
        .from("risk_changes")
        .select("change_key, summary, materiality, model")
        .eq("company_id", companyId)
        .not("summary", "is", null);
      if (error) throw new Error(error.message);
      return new Map(
        ((rows ?? []) as { change_key: string; summary: string; materiality: StoredSummary["materiality"]; model: string | null }[]).map((r) => [
          r.change_key,
          { summary: r.summary, materiality: r.materiality, model: r.model },
        ]),
      );
    },
    async replaceRows(companyId, fromYear, toYear, rows: readonly RiskChangeRow[]) {
      const del = await db.from("risk_changes").delete().eq("company_id", companyId).eq("from_year", fromYear).eq("to_year", toYear);
      if (del.error) throw new Error(del.error.message);
      if (rows.length === 0) return 0;
      const { error, count } = await db.from("risk_changes").insert([...rows], { count: "exact" });
      if (error) throw new Error(error.message);
      return count ?? rows.length;
    },
  };
}
