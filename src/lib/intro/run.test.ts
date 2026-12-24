import { describe, expect, it, vi } from "vitest";
import { createSecClient } from "@/lib/sec/client";
import { createFakeClock } from "../../../tests/fake-clock";
import { createFakeStore } from "../../../tests/fake-store";
import { loadFilingBytes } from "../../../tests/filing-fixtures";
import type { CreateMessage } from "../qa/answer.ts";
import { runIntro, type NewIntroRow } from "./run.ts";
import { CHECK_MODEL } from "./write.ts";

const ACCESSION = "0000104169-25-000021";

async function setup(document: Uint8Array = loadFilingBytes("WMT", 2025)) {
  const store = createFakeStore();
  const companyId = await store.upsertCompany({ cik: "0000104169", ticker: "WMT", name: "Walmart Inc.", sic_code: "5331", sector_profile: "retail", fiscal_year_end: "01-31" });
  await store.upsertFilings([
    { company_id: companyId, accession_no: ACCESSION, form: "10-K", fiscal_year: 2025, period_end: "2026-01-31", filed_at: "2026-03-13", primary_document: "wmt.htm" },
  ]);
  const fetchFn = vi.fn<typeof fetch>(async () => new Response(Buffer.from(document)));
  const saved: NewIntroRow[] = [];
  // Cites the first passage it was sent, three times over.
  const createMessage = vi.fn<CreateMessage>(async (params) => {
    if (params.model === CHECK_MODEL) {
      const text = JSON.stringify({ sentences: [1, 2, 3].map((number) => ({ number, reason: "Supported.", misleading: false })) });
      return { stop_reason: "end_turn", usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: "text", text }] } as unknown as Awaited<ReturnType<CreateMessage>>;
    }
    const first = (params.messages[0]!.content as { source: string; content: { text: string }[] }[])[0]!;
    const text = "Walmart runs large stores that sell groceries and household goods to people who want low prices close to where they live and work. ";
    return {
      model: params.model,
      stop_reason: "end_turn",
      usage: { input_tokens: 10_000, output_tokens: 1000 },
      content: ["Walmart", "It", "The company"].map((name) => ({ type: "text", text: text.replace("Walmart", name), citations: [{ type: "search_result_location", search_result_index: 0, source: first.source, cited_text: first.content[0]!.text }] })),
    } as unknown as Awaited<ReturnType<CreateMessage>>; // only the fields the code reads
  });
  const deps = {
    sec: createSecClient({ userAgent: "Test test@example.org", fetchFn, clock: createFakeClock() }),
    store,
    createMessage,
    saveIntro: async (row: NewIntroRow) => void saved.push(row),
    source: "web",
    visitor: "v1",
  };
  const filingId = (await store.getFilings(companyId))[0]!.id;
  return { store, deps, saved, fetchFn, createMessage, target: { companyId, name: "Walmart Inc.", ticker: "WMT", cik: "0000104169", filingId } };
}

describe("runIntro", () => {
  it("saves the report, writes from its Business section and logs the cost", async () => {
    const t = await setup();
    expect(await runIntro(t.target, t.deps)).toEqual({ status: "written", costUsd: 0.03 });
    expect(t.saved[0]).toMatchObject({ filing_id: t.target.filingId, status: "written", attempts: 1, cost_usd: 0.03 });
    expect(t.saved[0]!.sentences).toHaveLength(3);
    expect([...t.store.runs.values()][0]).toMatchObject({ status: "success", params: { mode: "intro", source: "web", visitor: "v1" }, counts: { cost_usd: 0.03 } });
  });

  it("leaves the report not searchable: a later text download still has its work to do", async () => {
    const t = await setup();
    await runIntro(t.target, t.deps);
    const [filing] = await t.store.getFilings(t.target.companyId);
    expect(filing).toMatchObject({ status: "downloaded", storage_path: "WMT/2025.htm" });
    expect(t.store.filingText.size).toBe(0);
  });

  it("doesn't download a saved report again", async () => {
    const t = await setup();
    await runIntro(t.target, t.deps);
    await runIntro(t.target, t.deps);
    expect(t.fetchFn).toHaveBeenCalledOnce();
  });

  it("marks a report without the form's sections unreadable and doesn't call Claude", async () => {
    const t = await setup(new TextEncoder().encode("<html><body><p>Our year in pictures.</p></body></html>"));
    expect(await runIntro(t.target, t.deps)).toEqual({ status: "unreadable", costUsd: 0 });
    expect((await t.store.getFilings(t.target.companyId))[0]!.status).toBe("failed");
    expect(t.createMessage).not.toHaveBeenCalled();
    expect(t.saved).toEqual([]);
  });

  it("logs a failed call as a failed run", async () => {
    const t = await setup();
    t.createMessage.mockRejectedValue(new Error("overloaded"));
    await expect(runIntro(t.target, t.deps)).rejects.toThrow("overloaded");
    expect([...t.store.runs.values()][0]).toMatchObject({ status: "failed", error: "overloaded" });
    expect(t.saved).toEqual([]);
  });
});
