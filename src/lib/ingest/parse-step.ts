/**
 * Ingest step 6: stored annual report → sections and chunks.
 * For each report in the window that's downloaded but not yet parsed (or all
 * of them with --reparse): read it from Storage, parse the target items,
 * cut passages, replace the filing's rows, then mark it parsed. A filing is
 * marked parsed only after its rows are written, so an interrupted run
 * simply redoes it next time. A report with none of the target items is
 * marked unreadable instead, so it never counts as a year to search.
 */
import { chunkSection } from "../filings/chunks.ts";
import { itemNumber } from "../filings/items.ts";
import { parseFiling } from "../filings/sections.ts";
import type { TenK } from "../sec/submissions.ts";
import type { IngestStore, SectionWithChunks } from "./store.ts";

export interface ParseStepResult {
  parsed: number;
  skipped: number;
  sections: number;
  chunks: number;
  /** Fiscal years whose report has none of the target items. */
  unreadable: number[];
  warnings: string[];
}

const ALREADY_PARSED = new Set(["parsed", "embedded"]);

export async function ingestParse(
  store: IngestStore,
  companyId: number,
  tenKs: readonly Pick<TenK, "accessionNumber" | "fiscalYear" | "form" | "primaryDocument">[],
  options: { reparse?: boolean } = {},
): Promise<ParseStepResult> {
  const filings = new Map((await store.getFilings(companyId)).map((f) => [f.accession_no, f]));
  const result: ParseStepResult = { parsed: 0, skipped: 0, sections: 0, chunks: 0, unreadable: [], warnings: [] };

  for (const tenK of tenKs) {
    const filing = filings.get(tenK.accessionNumber);
    if (!filing?.storage_path) {
      result.warnings.push(`FY${tenK.fiscalYear}: ${filing?.status === "failed" ? "over the storage limit" : "not downloaded"}, so not parsed`);
      continue;
    }
    if (ALREADY_PARSED.has(filing.status) && !options.reparse) {
      result.skipped++;
      continue;
    }

    const parsed = parseFiling(await store.downloadDocument(filing.storage_path), tenK.form);
    if (parsed.missing.length > 0) {
      result.warnings.push(`FY${tenK.fiscalYear}: Item ${parsed.missing.map((i) => itemNumber(i, tenK.form)).join(", Item ")} not found`);
    }
    for (const w of parsed.warnings) result.warnings.push(`FY${tenK.fiscalYear}: ${w}`);

    const sections: SectionWithChunks[] = parsed.sections.map((s) => ({
      item: s.item,
      title: s.title,
      page_start: s.pageStart,
      page_end: s.pageEnd,
      word_count: s.wordCount,
      chunks: chunkSection(s).map((c) => ({
        chunk_index: c.chunkIndex,
        heading: c.heading,
        kind: c.kind,
        page_start: c.pageStart,
        page_end: c.pageEnd,
        content: c.text,
        word_count: c.wordCount,
        token_count: c.tokenCount,
      })),
    }));

    const written = await store.replaceFilingText(
      { id: filing.id, company_id: companyId, fiscal_year: filing.fiscal_year },
      sections,
    );
    if (written === 0) {
      await store.markUnreadable(filing.id);
      result.unreadable.push(tenK.fiscalYear);
      continue;
    }
    await store.markParsed(filing.id);
    result.parsed++;
    result.sections += sections.length;
    result.chunks += written;
  }
  return result;
}
