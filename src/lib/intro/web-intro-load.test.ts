import { afterEach, describe, expect, it, vi } from "vitest";
import { introConfig, loadIntro, STALE_INTRO_RUN_MS, type IntroCompanyRow, type WebIntroDeps } from "./web-intro-load.ts";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const ON = introConfig({ INTROS_ENABLED: "true" });
const DE: IntroCompanyRow = { id: 9, name: "Deere", ticker: "DE", cik: "0000315189", filings: [{ id: 5, fiscal_year: 2026, form: "10-K", status: "listed" }], intros: [] };

function deps(over: Partial<WebIntroDeps> = {}) {
  return {
    config: ON,
    visitor: "v1",
    company: async () => DE,
    runningSince: async () => null,
    countSince: async () => 0,
    spaceUsed: async () => ({ databaseBytes: 1, storageBytes: 1 }),
    nowMs: () => NOW,
    ...over,
    run: vi.fn(over.run ?? (async () => undefined)),
  };
}

afterEach(() => vi.restoreAllMocks());

describe("loadIntro", () => {
  it("writes from the newest report", async () => {
    const d = deps();
    expect(await loadIntro("DE", d)).toEqual({ status: "done" });
    expect(d.run).toHaveBeenCalledWith(DE, 5, "v1");
  });

  it("does nothing when the intro is there, even when switched off", async () => {
    const d = deps({ config: introConfig({}), company: async () => ({ ...DE, intros: [{ filing_id: 5, status: "written", sentences: [] }] }) });
    expect(await loadIntro("DE", d)).toEqual({ status: "done" });
    expect(d.run).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<WebIntroDeps>, string]>([
    ["unknown company", { company: async () => null }, "not_found"],
    ["switched off", { config: introConfig({}) }, "disabled"],
    ["one already running", { runningSince: async () => new Date(NOW - 5000).toISOString() }, "busy"],
    ["visitor's hour used up", { countSince: async (_, v) => (v ? 10 : 10) }, "limited"],
    ["site's day used up", { countSince: async (_, v) => (v ? 0 : 70) }, "limited"],
    ["storage 90% full", { spaceUsed: async () => ({ databaseBytes: 1, storageBytes: 0.9 * ON.storageLimitBytes }) }, "full"],
  ])("refuses: %s", async (_, over, status) => {
    const d = deps(over);
    expect((await loadIntro("DE", d)).status).toBe(status);
    expect(d.run).not.toHaveBeenCalled();
  });

  it("ignores a run that died", async () => {
    const d = deps({ runningSince: async () => new Date(NOW - STALE_INTRO_RUN_MS).toISOString() });
    expect((await loadIntro("DE", d)).status).toBe("done");
  });

  it("pays once for two visitors at the same moment", async () => {
    let release = () => {};
    const d = deps({ run: () => new Promise<void>((r) => (release = r)) });
    const both = Promise.all([loadIntro("DE", d), loadIntro("DE", d)]);
    await vi.waitFor(() => expect(d.run).toHaveBeenCalled());
    release();
    expect(await both).toEqual([{ status: "done" }, { status: "done" }]);
    expect(d.run).toHaveBeenCalledOnce();
  });

  it("reports a failure plainly, without the error's text", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const out = await loadIntro("DE", deps({ run: async () => { throw new Error("secret detail"); } }));
    expect(out.status).toBe("failed");
    expect(JSON.stringify(out)).not.toContain("secret detail");
  });
});
