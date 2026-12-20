import { describe, expect, it } from "vitest";
import { runTextLoad } from "@/lib/ingest/text-run";
import { createSecClient } from "@/lib/sec/client";
import { EMBEDDING_DIMENSIONS, type VoyageClient } from "@/lib/voyage/client";
import { createFakeClock } from "../../../tests/fake-clock";
import { loadFilingBytes } from "../../../tests/filing-fixtures";
import { createFakeStore } from "../../../tests/fake-store";

const ACCESSION = "0000104169-25-000021";

/** SEC stand-in serving Walmart's real fiscal 2025 10-K for any document URL. */
function fakeSec() {
  const asked: string[] = [];
  const fetchFn: typeof fetch = async (input) => {
    asked.push(String(input));
    const body = String(input).includes("/Archives/") ? Buffer.from(loadFilingBytes("WMT", 2025)) : null;
    return body ? new Response(body) : new Response("not found", { status: 404 });
  };
  return { sec: createSecClient({ userAgent: "Test test@example.org", fetchFn, clock: createFakeClock() }), asked };
}

function fakeVoyage(): VoyageClient & { inputs: number } {
  let inputs = 0;
  let requests = 0;
  return {
    model: "voyage-4",
    get inputs() {
      return inputs;
    },
    get requestCount() {
      return requests;
    },
    get tokenCount() {
      return inputs * 10;
    },
    async embed(texts) {
      requests++;
      inputs += texts.length;
      return { embeddings: texts.map(() => new Array<number>(EMBEDDING_DIMENSIONS).fill(0.1)), tokens: texts.length * 10 };
    },
  };
}

async function walmart() {
  const store = createFakeStore();
  const companyId = await store.upsertCompany({
    cik: "0000104169",
    ticker: "WMT",
    name: "Walmart Inc.",
    sic_code: "5331",
    sector_profile: "retail",
    fiscal_year_end: "01-31",
  });
  await store.upsertFilings([
    {
      company_id: companyId,
      accession_no: ACCESSION,
      form: "10-K",
      fiscal_year: 2025,
      period_end: "2026-01-31",
      filed_at: "2026-03-13",
      primary_document: "wmt-20260131.htm",
    },
  ]);
  return { store, target: { companyId, ticker: "WMT", cik: "0000104169", fiscalYear: 2025 } };
}

describe("runTextLoad", () => {
  it("downloads, splits and embeds one 10-K, and logs the run as a website text load", async () => {
    const { store, target } = await walmart();
    const { sec, asked } = fakeSec();
    const voyage = fakeVoyage();
    let ms = 0;
    const result = await runTextLoad(target, { sec, store, voyage, source: "web", visitor: "0123abcd0123abcd", now: () => "T", nowMs: () => (ms += 6000) });

    expect(asked).toEqual([expect.stringContaining("/Archives/edgar/data/104169/000010416925000021/wmt-20260131.htm")]);
    expect(result).toMatchObject({ downloaded: true, sections: 5, secRequests: 1, seconds: 6 });
    expect(result.passages).toBeGreaterThan(100);
    expect(result.embedded).toBe(result.passages);
    expect(voyage.inputs).toBe(result.passages);
    expect(store.documents.has("WMT/2025.htm")).toBe(true);
    expect(store.runs.get(result.runId)).toMatchObject({
      ticker: "WMT",
      params: { mode: "text", source: "web", visitor: "0123abcd0123abcd", year: 2025 },
      status: "success",
      company_id: target.companyId,
      counts: { documents_downloaded: 1, sections: 5, passages_embedded: result.passages, seconds: 6 },
    });
  });

  it("resumes: a year already done is skipped at every step, with no SEC or Voyage requests", async () => {
    const { store, target } = await walmart();
    await runTextLoad(target, { sec: fakeSec().sec, store, voyage: fakeVoyage(), source: "web", now: () => "T" });
    const { sec, asked } = fakeSec();
    const voyage = fakeVoyage();
    const again = await runTextLoad(target, { sec, store, voyage, source: "web", now: () => "T" });
    expect(again).toMatchObject({ downloaded: false, embedded: 0 });
    expect(asked).toEqual([]);
    expect(voyage.requestCount).toBe(0);
  });

  it("fails, logged, for a year with no listed 10-K", async () => {
    const { store, target } = await walmart();
    await expect(
      runTextLoad({ ...target, fiscalYear: 2019 }, { sec: fakeSec().sec, store, voyage: fakeVoyage(), source: "web", now: () => "T" }),
    ).rejects.toThrow(/No 10-K is listed for fiscal 2019/);
    expect(store.runs.get(1)).toMatchObject({ status: "failed", params: { mode: "text", year: 2019 } });
  });
});
