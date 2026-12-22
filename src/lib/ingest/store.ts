/**
 * Everything the ingest pipeline needs from the database, as one interface.
 * The real implementation (supabase-store.ts) uses supabase-js; tests use an
 * in-memory fake. Column names match the tables in supabase/migrations/.
 */

export interface CompanyRow {
  cik: string;
  ticker: string;
  name: string;
  sic_code: string | null;
  sector_profile: string;
  fiscal_year_end: string | null;
}

export interface FilingRow {
  company_id: number;
  accession_no: string;
  form: string;
  fiscal_year: number;
  period_end: string;
  filed_at: string;
  primary_document: string;
  // status and storage_path are deliberately absent: re-running submissions
  // must not reset what later steps (download, parse) have recorded.
}

export interface FactRow {
  company_id: number;
  concept: string;
  unit: string;
  value: number;
  period_start: string | null;
  period_end: string;
  fiscal_year: number;
  accession_no: string;
  filed_at: string;
  form: string;
}

export interface RatioRow {
  company_id: number;
  fiscal_year: number;
  metric: string;
  status: "ok" | "not_applicable";
  value: number | null;
  reason: string | null;
  inputs: { values: Record<string, unknown>; notes: string[] };
  profile: string;
  computed_at: string;
}

export interface RedFlagRow {
  company_id: number;
  fiscal_year: number;
  rule: string;
  detail: string;
  evidence: { values: Record<string, number>; notes: string[] };
}

/** A filings row as stored, for steps that work on documents. */
export interface StoredFiling {
  id: number;
  accession_no: string;
  /** "10-K", "20-F" or "40-F". */
  form: string;
  fiscal_year: number;
  primary_document: string;
  storage_path: string | null;
  status: string;
}

/** A passage to store (ids are filled in by the store). */
export interface ChunkRow {
  chunk_index: number;
  heading: string | null;
  kind: "text" | "table";
  page_start: number;
  page_end: number;
  content: string;
  word_count: number;
  token_count: number;
}

/** A parsed section and its passages. */
export interface SectionWithChunks {
  item: string;
  title: string;
  page_start: number;
  page_end: number;
  word_count: number;
  chunks: ChunkRow[];
}

/** A stored passage that has no embedding yet. */
export interface ChunkToEmbed {
  id: number;
  item: string;
  section_title: string;
  heading: string | null;
  content: string;
  token_count: number;
}

export type RunStatus = "running" | "success" | "failed";

export interface RunUpdate {
  company_id?: number;
  status?: RunStatus;
  step?: string;
  counts?: Record<string, number>;
  error?: string;
  finished_at?: string;
}

export interface IngestStore {
  /** Creates an ingestion_runs row and returns its id. */
  startRun(ticker: string, params: Record<string, unknown>): Promise<number>;
  updateRun(runId: number, update: RunUpdate): Promise<void>;
  /** Inserts or updates by CIK; returns the company id. */
  upsertCompany(row: CompanyRow): Promise<number>;
  /** Inserts or updates by accession number; returns how many rows were written. */
  upsertFilings(rows: readonly FilingRow[]): Promise<number>;
  /** Inserts or updates by (company, concept, unit, period); returns how many rows were written. */
  upsertFacts(rows: readonly FactRow[]): Promise<number>;
  /** A company's stored facts that came from one filing. */
  getFactsFromFiling(companyId: number, accessionNo: string): Promise<FactRow[]>;
  /** Inserts or updates by (company, fiscal year, metric); returns how many rows were written. */
  upsertRatios(rows: readonly RatioRow[]): Promise<number>;
  /**
   * Deletes a company's ratios for metrics not in `keep`: metrics its
   * profile no longer defines (e.g. after moving from the retail crash test
   * to the generic profile). Returns rows deleted.
   */
  deleteRatiosExcept(companyId: number, keep: readonly string[]): Promise<number>;
  /**
   * Replaces all of a company's red flags. Replace, not upsert: a flag that
   * no longer fires (e.g. after a restatement) must disappear.
   */
  replaceRedFlags(companyId: number, rows: readonly RedFlagRow[]): Promise<number>;

  // --- raw filing documents (Supabase Storage, bucket raw-filings) ---
  getFilings(companyId: number): Promise<StoredFiling[]>;
  /** True if a file already exists at this path in the bucket. */
  documentExists(path: string): Promise<boolean>;
  /** Uploads without overwriting; "exists" if something is already at the path. */
  uploadDocument(path: string, bytes: Uint8Array): Promise<"uploaded" | "exists">;
  /** Records where a filing's document is stored and sets status to downloaded. */
  markDownloaded(accessionNo: string, storagePath: string): Promise<void>;
  /** Reads a stored document's bytes. */
  downloadDocument(path: string): Promise<Uint8Array>;

  // --- parsed text ---
  /**
   * Replaces a filing's sections and chunks (deleting the old ones first) and
   * returns how many chunks were written. Does not change the filing's status.
   */
  replaceFilingText(
    filing: { id: number; company_id: number; fiscal_year: number },
    sections: readonly SectionWithChunks[],
  ): Promise<number>;
  markParsed(filingId: number): Promise<void>;
  /** Status "failed": the report's text can't be searched (unreadable.ts). */
  markUnreadable(filingId: number): Promise<void>;

  // --- embeddings ---
  /** A filing's passages whose embedding is still empty, in passage order. */
  getChunksToEmbed(filingId: number): Promise<ChunkToEmbed[]>;
  /** Saves one embedding per passage id, with the model that made it; returns how many were saved. */
  saveEmbeddings(rows: readonly { id: number; embedding: readonly number[] }[], model: string): Promise<number>;
  markEmbedded(filingId: number): Promise<void>;
}
