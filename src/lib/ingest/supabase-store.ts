/**
 * IngestStore backed by Supabase. Server and scripts only: it uses the
 * SECRET key, which bypasses row-level security. Never import this from
 * browser code.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createDbFetch } from "../db-fetch.ts";
import { checkEnv, type Env } from "../env.ts";
import type {
  ChunkToEmbed,
  CompanyRow,
  FactRow,
  FilingRow,
  IngestStore,
  RatioRow,
  RedFlagRow,
  RunUpdate,
  StoredFiling,
} from "./store.ts";

export const RAW_FILINGS_BUCKET = "raw-filings";

/** Rows per upsert request: keeps each request small; ~4,000 facts → 8 requests. */
export const FACT_BATCH_SIZE = 500;

/** Pages of 1,000 passages read per filing at most (a 10-K has ~300). */
const MAX_CHUNK_PAGES = 5;
/** Embedding updates sent at the same time (measured 2026-12-21: 16 is a third faster than 8, 32 no faster than 16). */
const EMBEDDING_UPDATE_CONCURRENCY = 16;

function fail(operation: string, message: string): never {
  throw new Error(`Supabase ${operation} failed: ${message}`);
}

/** supabase-js returns untyped rows without generated types, so check the id ourselves. */
function idFrom(data: unknown, operation: string): number {
  const id = (data as { id?: unknown } | null)?.id;
  if (typeof id !== "number") fail(operation, "no id returned");
  return id;
}

export function createSupabaseStore(client: SupabaseClient): IngestStore {
  return {
    async startRun(ticker, params) {
      const { data, error } = await client.from("ingestion_runs").insert({ ticker, params }).select("id").single();
      if (error) fail("start run", error.message);
      return idFrom(data, "start run");
    },

    async updateRun(runId: number, update: RunUpdate) {
      const { error } = await client.from("ingestion_runs").update(update).eq("id", runId);
      if (error) fail("update run", error.message);
    },

    async upsertCompany(row: CompanyRow) {
      // A ticker the SEC has given to another company (tickers get reused): free it
      // from the old holder, which pages still find by its CIK (decisions 2026-12-19).
      const holder = await client.from("companies").select("cik").eq("ticker", row.ticker).neq("cik", row.cik).maybeSingle();
      if (holder.error) fail("find ticker holder", holder.error.message);
      const oldCik = (holder.data as { cik: string } | null)?.cik;
      if (oldCik) {
        const freed = await client.from("companies").update({ ticker: `CIK${oldCik}` }).eq("cik", oldCik);
        if (freed.error) fail("free reused ticker", freed.error.message);
      }
      const { data, error } = await client.from("companies").upsert(row, { onConflict: "cik" }).select("id").single();
      if (error) fail("upsert company", error.message);
      return idFrom(data, "upsert company");
    },

    async upsertFilings(rows: readonly FilingRow[]) {
      if (rows.length === 0) return 0;
      const { data, error } = await client
        .from("filings")
        .upsert([...rows], { onConflict: "accession_no" })
        .select("id");
      if (error) fail("upsert filings", error.message);
      return Array.isArray(data) ? data.length : 0;
    },

    async upsertFacts(rows: readonly FactRow[]) {
      let written = 0;
      for (let i = 0; i < rows.length; i += FACT_BATCH_SIZE) {
        const batch = rows.slice(i, i + FACT_BATCH_SIZE);
        // Same columns as the financial_facts_one_per_period unique constraint.
        const { error, count } = await client
          .from("financial_facts")
          .upsert([...batch], { onConflict: "company_id,concept,unit,period_start,period_end", count: "exact" });
        if (error) fail(`upsert facts (rows ${i + 1}–${i + batch.length})`, error.message);
        written += count ?? batch.length;
      }
      return written;
    },

    async getFactsFromFiling(companyId: number, accessionNo: string) {
      const { data, error } = await client
        .from("financial_facts")
        .select("company_id, concept, unit, value, period_start, period_end, fiscal_year, accession_no, filed_at, form")
        .eq("company_id", companyId)
        .eq("accession_no", accessionNo)
        .order("id")
        .limit(1000);
      if (error) fail("read facts from filing", error.message);
      return ((data ?? []) as FactRow[]).map((r) => ({ ...r, value: Number(r.value) }));
    },

    async upsertRatios(rows: readonly RatioRow[]) {
      let written = 0;
      for (let i = 0; i < rows.length; i += FACT_BATCH_SIZE) {
        const batch = rows.slice(i, i + FACT_BATCH_SIZE);
        const { error, count } = await client
          .from("ratios")
          .upsert([...batch], { onConflict: "company_id,fiscal_year,metric", count: "exact" });
        if (error) fail(`upsert ratios (rows ${i + 1}–${i + batch.length})`, error.message);
        written += count ?? batch.length;
      }
      return written;
    },

    async deleteRatiosExcept(companyId: number, keep: readonly string[]) {
      // Metric ids are snake_case (checked), so the list needs no quoting.
      if (keep.length === 0 || keep.some((m) => !/^[a-z0-9_]+$/.test(m))) fail("delete old ratios", "bad metric id list");
      const { error, count } = await client
        .from("ratios")
        .delete({ count: "exact" })
        .eq("company_id", companyId)
        .not("metric", "in", `(${keep.join(",")})`);
      if (error) fail("delete old ratios", error.message);
      return count ?? 0;
    },

    async replaceRedFlags(companyId: number, rows: readonly RedFlagRow[]) {
      // Two requests, not one transaction: if the insert fails, the run is
      // logged as failed and the next run rebuilds the flags.
      const { error: deleteError } = await client.from("red_flags").delete().eq("company_id", companyId);
      if (deleteError) fail("delete red flags", deleteError.message);
      if (rows.length === 0) return 0;
      const { error, count } = await client.from("red_flags").insert([...rows], { count: "exact" });
      if (error) fail("insert red flags", error.message);
      return count ?? rows.length;
    },

    async getFilings(companyId: number) {
      const { data, error } = await client
        .from("filings")
        .select("id, accession_no, form, fiscal_year, primary_document, storage_path, status")
        .eq("company_id", companyId);
      if (error) fail("get filings", error.message);
      return (data ?? []).map(
        (r): StoredFiling => ({
          id: Number(r.id),
          accession_no: String(r.accession_no),
          form: String(r.form),
          fiscal_year: Number(r.fiscal_year),
          primary_document: String(r.primary_document),
          storage_path: r.storage_path === null ? null : String(r.storage_path),
          status: String(r.status),
        }),
      );
    },

    async documentExists(path: string) {
      const slash = path.lastIndexOf("/");
      const folder = slash === -1 ? "" : path.slice(0, slash);
      const name = path.slice(slash + 1);
      const { data, error } = await client.storage.from(RAW_FILINGS_BUCKET).list(folder, { search: name, limit: 100 });
      if (error) fail("check document", error.message);
      return (data ?? []).some((item) => item.name === name);
    },

    async uploadDocument(path: string, bytes: Uint8Array) {
      const { error } = await client.storage
        .from(RAW_FILINGS_BUCKET)
        .upload(path, bytes, { contentType: "text/html", upsert: false });
      if (!error) return "uploaded";
      // Never overwrite: an existing file means it's already saved.
      const status = (error as { statusCode?: string | number }).statusCode;
      if (String(status) === "409" || /already exists/i.test(error.message)) return "exists";
      fail(`upload ${path}`, error.message);
    },

    async markDownloaded(accessionNo: string, storagePath: string) {
      const { error } = await client
        .from("filings")
        .update({ storage_path: storagePath, status: "downloaded" })
        .eq("accession_no", accessionNo);
      if (error) fail("mark filing downloaded", error.message);
    },

    async downloadDocument(path: string) {
      const { data, error } = await client.storage.from(RAW_FILINGS_BUCKET).download(path);
      if (error || !data) fail(`download ${path}`, error?.message ?? "no data");
      return new Uint8Array(await data.arrayBuffer());
    },

    async replaceFilingText(filing, sections) {
      // Deleting the sections deletes their chunks too (on delete cascade).
      const { error: deleteError } = await client.from("sections").delete().eq("filing_id", filing.id);
      if (deleteError) fail("delete sections", deleteError.message);
      if (sections.length === 0) return 0;

      const { data: inserted, error: sectionError } = await client
        .from("sections")
        .insert(
          sections.map((s) => ({
            filing_id: filing.id,
            item: s.item,
            title: s.title,
            page_start: s.page_start,
            page_end: s.page_end,
            word_count: s.word_count,
          })),
        )
        .select("id, item");
      if (sectionError) fail("insert sections", sectionError.message);
      const sectionIds = new Map((inserted ?? []).map((r) => [String(r.item), Number(r.id)]));

      const rows = sections.flatMap((s) =>
        s.chunks.map((c) => ({
          ...c,
          section_id: sectionIds.get(s.item),
          filing_id: filing.id,
          company_id: filing.company_id,
          fiscal_year: filing.fiscal_year,
          item: s.item,
        })),
      );
      let written = 0;
      for (let i = 0; i < rows.length; i += FACT_BATCH_SIZE) {
        const batch = rows.slice(i, i + FACT_BATCH_SIZE);
        const { error, count } = await client.from("chunks").insert(batch, { count: "exact" });
        if (error) fail(`insert chunks (rows ${i + 1}–${i + batch.length})`, error.message);
        written += count ?? batch.length;
      }
      return written;
    },

    async markUnreadable(filingId: number) {
      const { error } = await client.from("filings").update({ status: "failed" }).eq("id", filingId);
      if (error) fail("mark filing unreadable", error.message);
    },

    async markParsed(filingId: number) {
      const { error } = await client.from("filings").update({ status: "parsed" }).eq("id", filingId);
      if (error) fail("mark filing parsed", error.message);
    },

    async getChunksToEmbed(filingId: number) {
      const out: ChunkToEmbed[] = [];
      // Paged: the API returns at most 1,000 rows per request. A 10-K has ~300 passages.
      for (let page = 0; page < MAX_CHUNK_PAGES; page++) {
        const from = page * 1000;
        const { data, error } = await client
          .from("chunks")
          .select("id, item, heading, content, token_count, sections(title)")
          .eq("filing_id", filingId)
          .is("embedding", null)
          .order("id")
          .range(from, from + 999);
        if (error) fail("get passages to embed", error.message);
        for (const r of data ?? []) {
          const section = r.sections as unknown as { title?: unknown } | null;
          out.push({
            id: Number(r.id),
            item: String(r.item),
            section_title: String(section?.title ?? ""),
            heading: r.heading === null ? null : String(r.heading),
            content: String(r.content),
            token_count: Number(r.token_count),
          });
        }
        if ((data ?? []).length < 1000) return out;
      }
      fail("get passages to embed", `more than ${MAX_CHUNK_PAGES * 1000} passages in one filing`);
    },

    async saveEmbeddings(rows, model) {
      // One update per passage, a few at a time. pgvector reads the "[0.1,0.2,...]" text form.
      let saved = 0;
      for (let i = 0; i < rows.length; i += EMBEDDING_UPDATE_CONCURRENCY) {
        const group = rows.slice(i, i + EMBEDDING_UPDATE_CONCURRENCY);
        const results = await Promise.all(
          group.map((row) =>
            client
              .from("chunks")
              .update({ embedding: JSON.stringify(row.embedding), embedding_model: model })
              .eq("id", row.id),
          ),
        );
        for (const { error } of results) if (error) fail("save embedding", error.message);
        saved += group.length;
      }
      return saved;
    },

    async markEmbedded(filingId: number) {
      const { error } = await client.from("filings").update({ status: "embedded" }).eq("id", filingId);
      if (error) fail("mark filing embedded", error.message);
    },
  };
}

/**
 * A Supabase client with the SECRET key, from .env.local. Server and scripts
 * only. Clear errors that never print key values.
 */
export function createSecretClientFromEnv(env: Env = process.env): SupabaseClient {
  const results = checkEnv(env);
  for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY"]) {
    const result = results.find((r) => r.name === name);
    if (result?.status !== "ok") throw new Error(`${name} ${result?.problem ?? "is not set"} (fix it in .env.local)`);
  }
  const url = env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const secretKey = env.SUPABASE_SECRET_KEY ?? "";
  return createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: createDbFetch() } });
}

/** Builds the store from .env.local. */
export function createSupabaseStoreFromEnv(env: Env = process.env): IngestStore {
  return createSupabaseStore(createSecretClientFromEnv(env));
}
