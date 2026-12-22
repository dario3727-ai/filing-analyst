import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_TEXT_DAILY,
  DEFAULT_TEXT_HOURLY_PER_VISITOR,
  loadTenK,
  STALE_TEXT_RUN_MS,
  textLoadConfig,
  type TextLoadCompany,
  type WebTextLoadDeps,
} from "./web-text-load.ts";

import { UnreadableReportError } from "../ingest/unreadable.ts";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const MB = 1024 * 1024;
const ON = { enabled: true, dailyLimit: 20, hourlyPerVisitor: 10, databaseLimitBytes: 500 * MB, storageLimitBytes: 1024 * MB };
const IMO: TextLoadCompany = {
  id: 7,
  ticker: "IMO",
  cik: "0000049938",
  filings: [2021, 2022, 2023, 2024, 2025].map((fiscal_year) => ({ fiscal_year, form: "10-K", storage_path: null, status: "listed" })),
};

function deps(over: Partial<WebTextLoadDeps> = {}): WebTextLoadDeps & { run: ReturnType<typeof vi.fn> } {
  return {
    config: ON,
    visitor: "v1",
    company: async () => IMO,
    runningSince: async () => null,
    countSince: async () => 0,
    spaceUsed: async () => ({ databaseBytes: 60 * MB, storageBytes: 50 * MB }),
    nowMs: () => NOW,
    ...over,
    run: vi.fn(over.run ?? (async () => ({ seconds: 12 }))),
  };
}

const pick = (year: number, selection = [2024, 2025]) => ({ year, selection });

describe("loadTenK", () => {
  it("downloads a picked year and reports how long it took", async () => {
    const d = deps();
    expect(await loadTenK("IMO", pick(2025), d)).toEqual({ status: "done", year: 2025, seconds: 12 });
    expect(d.run).toHaveBeenCalledWith(IMO, 2025, "v1");
  });

  it("answers 'done' at once for a year already downloaded, so a stopped download resumes, even when switched off", async () => {
    const withText = { ...IMO, filings: IMO.filings.map((f) => (f.fiscal_year === 2025 ? { ...f, storage_path: "IMO/2025.htm", status: "embedded" } : f)) };
    const d = deps({ company: async () => withText, config: { ...ON, enabled: false } });
    expect(await loadTenK("IMO", pick(2025), d)).toEqual({ status: "done", year: 2025 });
    expect(d.run).not.toHaveBeenCalled();
  });

  it("runs a year again when its file is stored but splitting or embedding didn't finish", async () => {
    const stopped = { ...IMO, filings: IMO.filings.map((f) => (f.fiscal_year === 2025 ? { ...f, storage_path: "IMO/2025.htm", status: "parsed" } : f)) };
    const d = deps({ company: async () => stopped });
    expect(await loadTenK("IMO", pick(2025), d)).toEqual({ status: "done", year: 2025, seconds: 12 });
    expect(d.run).toHaveBeenCalledOnce();
  });

  it("says a report can't be searched, and doesn't try it again", async () => {
    const message = /FY2025 20-F: Filer couldn't find/;
    const first = deps({
      run: async () => {
        throw new UnreadableReportError(2025, "20-F", "no_sections");
      },
    });
    expect(await loadTenK("IMO", pick(2025), first)).toMatchObject({ status: "unreadable", message: expect.stringMatching(message) });

    const failed = { ...IMO, filings: IMO.filings.map((f) => ({ ...f, form: "20-F", ...(f.fiscal_year === 2025 ? { storage_path: "IMO/2025.htm", status: "failed" } : {}) })) };
    const again = deps({ company: async () => failed });
    expect(await loadTenK("IMO", pick(2025), again)).toMatchObject({ status: "unreadable", message: expect.stringMatching(message) });
    expect(again.run).not.toHaveBeenCalled();
    // Never stored: it was over the size limit.
    const large = deps({ company: async () => ({ ...failed, filings: failed.filings.map((f) => ({ ...f, storage_path: null })) }) });
    expect(await loadTenK("IMO", pick(2025), large)).toMatchObject({ status: "unreadable", message: expect.stringMatching(/over the 50 MB/) });
  });

  it("names the form the company files", async () => {
    const spot = { ...IMO, filings: IMO.filings.map((f) => ({ ...f, form: "20-F" })) };
    const off = deps({ company: async () => spot, config: { ...ON, enabled: false } });
    expect(await loadTenK("IMO", pick(2025), off)).toMatchObject({ message: expect.stringMatching(/^Downloading 20-Fs is/) });
  });

  it("needs a loaded company and a listed year", async () => {
    expect(await loadTenK("ZZZ", pick(2025), deps({ company: async () => null }))).toMatchObject({ status: "not_found" });
    expect(await loadTenK("IMO", pick(2019, [2019]), deps())).toMatchObject({ status: "not_found", message: expect.stringMatching(/2019/) });
  });

  it("checks the selection again: no gaps, at most 5, only listed years", async () => {
    expect(await loadTenK("IMO", pick(2025, [2021, 2024, 2025]), deps())).toMatchObject({ status: "invalid", message: expect.stringMatching(/gaps/) });
    expect(await loadTenK("IMO", pick(2025, [2018, 2025]), deps())).toMatchObject({ status: "invalid" });
    expect(await loadTenK("IMO", pick(2025, [2024]), deps())).toMatchObject({ status: "invalid" });
  });

  it("is off unless switched on", async () => {
    const d = deps({ config: { ...ON, enabled: false } });
    expect(await loadTenK("IMO", pick(2025), d)).toMatchObject({ status: "disabled" });
    expect(d.run).not.toHaveBeenCalled();
  });

  it("waits for another download of the company, but not a stale one", async () => {
    const busy = deps({ runningSince: async () => new Date(NOW - 30_000).toISOString() });
    expect(await loadTenK("IMO", pick(2025), busy)).toMatchObject({ status: "busy" });
    const stale = deps({ runningSince: async () => new Date(NOW - STALE_TEXT_RUN_MS - 1).toISOString() });
    expect(await loadTenK("IMO", pick(2025), stale)).toMatchObject({ status: "done" });
  });

  it("limits a visitor per rolling hour and the site per UTC day", async () => {
    const asked: [string, string | undefined][] = [];
    const visitor = deps({ countSince: async (since, v) => (asked.push([since, v]), v ? 10 : 0) });
    expect(await loadTenK("IMO", pick(2025), visitor)).toMatchObject({ status: "limited", message: expect.stringMatching(/10 10-K downloads per hour/) });
    expect(asked[0]).toEqual(["2026-12-20T11:00:00.000Z", "v1"]);

    const site = deps({ countSince: async (since, v) => (asked.push([since, v]), v ? 0 : 20) });
    expect(await loadTenK("IMO", pick(2025), site)).toMatchObject({ status: "limited", message: expect.stringMatching(/today/) });
    expect(asked.at(-1)).toEqual(["2026-12-20T00:00:00.000Z", undefined]);
    expect(visitor.run).not.toHaveBeenCalled();
    expect(site.run).not.toHaveBeenCalled();
  });

  it("pauses new downloads at 90% of the database or of file storage", async () => {
    const db = deps({ spaceUsed: async () => ({ databaseBytes: 450 * MB, storageBytes: 0 }) });
    expect(await loadTenK("IMO", pick(2025), db)).toMatchObject({ status: "full" });
    const files = deps({ spaceUsed: async () => ({ databaseBytes: 0, storageBytes: 922 * MB }) });
    expect(await loadTenK("IMO", pick(2025), files)).toMatchObject({ status: "full" });
    const under = deps({ spaceUsed: async () => ({ databaseBytes: 449 * MB, storageBytes: 921 * MB }) });
    expect(await loadTenK("IMO", pick(2025), under)).toMatchObject({ status: "done" });
  });

  it("shares one run between simultaneous requests for the same year, and hides error details", async () => {
    let finish: () => void = () => undefined;
    const d = deps({ run: () => new Promise((resolve) => (finish = () => resolve({ seconds: 9 }))) });
    const a = loadTenK("IMO", pick(2025), d);
    const b = loadTenK("IMO", pick(2025), d);
    await vi.waitFor(() => expect(d.run).toHaveBeenCalled());
    finish();
    expect(await Promise.all([a, b])).toEqual([
      { status: "done", year: 2025, seconds: 9 },
      { status: "done", year: 2025, seconds: 9 },
    ]);
    expect(d.run).toHaveBeenCalledOnce();

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = deps({ run: async () => Promise.reject(new Error("upload failed: secret detail")) });
    const outcome = await loadTenK("IMO", pick(2025), broken);
    expect(outcome).toMatchObject({ status: "failed" });
    expect(JSON.stringify(outcome)).not.toContain("secret detail");
  });
});

describe("textLoadConfig", () => {
  it("is off with the decided defaults unless configured", () => {
    expect(textLoadConfig({})).toEqual({
      enabled: false,
      dailyLimit: DEFAULT_TEXT_DAILY,
      hourlyPerVisitor: DEFAULT_TEXT_HOURLY_PER_VISITOR,
      databaseLimitBytes: 500 * MB,
      storageLimitBytes: 1024 * MB,
    });
    expect(textLoadConfig({ TEXT_LOADS_ENABLED: "true", DATABASE_LIMIT_MB: "8192" })).toMatchObject({
      enabled: true,
      databaseLimitBytes: 8192 * MB,
    });
  });
});
