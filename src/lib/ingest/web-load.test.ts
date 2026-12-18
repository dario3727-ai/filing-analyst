import { describe, expect, it, vi } from "vitest";
import { SecHttpError } from "@/lib/sec/client";
import { loadCompanyNumbers, STALE_RUN_MS, type WebLoadDeps } from "@/lib/ingest/web-load";

const NOW = Date.parse("2026-12-18T12:00:00Z");

function deps(over: Partial<WebLoadDeps> = {}): WebLoadDeps & { run: ReturnType<typeof vi.fn> } {
  return {
    isLoaded: async () => false,
    inSecList: async () => true,
    runningSince: async () => null,
    nowMs: () => NOW,
    ...over,
    run: vi.fn(over.run ?? (async () => undefined)),
  };
}

describe("loadCompanyNumbers", () => {
  it("runs a load for an SEC company that isn't loaded", async () => {
    const d = deps();
    expect(await loadCompanyNumbers("AAPL", d)).toEqual({ status: "loaded" });
    expect(d.run).toHaveBeenCalledWith("AAPL");
  });

  it("does nothing for a loaded company, and refuses tickers the SEC doesn't list", async () => {
    const loaded = deps({ isLoaded: async () => true });
    expect(await loadCompanyNumbers("TGT", loaded)).toEqual({ status: "loaded" });
    const unknown = deps({ inSecList: async () => false });
    expect(await loadCompanyNumbers("ZZZZQ", unknown)).toEqual({ status: "not_found" });
    expect(loaded.run).not.toHaveBeenCalled();
    expect(unknown.run).not.toHaveBeenCalled();
  });

  it("answers 'loading' while another load of the company is recent, but not for a stale one", async () => {
    const recent = deps({ runningSince: async () => new Date(NOW - 30_000).toISOString() });
    expect(await loadCompanyNumbers("AAPL", recent)).toEqual({ status: "loading" });
    expect(recent.run).not.toHaveBeenCalled();

    const stale = deps({ runningSince: async () => new Date(NOW - STALE_RUN_MS - 1).toISOString() });
    expect(await loadCompanyNumbers("AAPL", stale)).toEqual({ status: "loaded" });
    expect(stale.run).toHaveBeenCalledOnce();
  });

  it("shares one run between requests that arrive while it's running", async () => {
    let finish: () => void = () => undefined;
    const d = deps({ run: () => new Promise<void>((resolve) => (finish = resolve)) });
    const first = loadCompanyNumbers("MSFT", d);
    const second = loadCompanyNumbers("MSFT", d);
    await vi.waitFor(() => expect(d.run).toHaveBeenCalled());
    finish();
    expect(await Promise.all([first, second])).toEqual([{ status: "loaded" }, { status: "loaded" }]);
    expect(d.run).toHaveBeenCalledOnce();
  });

  it("explains a company the SEC has no financial data for, and hides other errors", async () => {
    const noData = deps({ run: async () => Promise.reject(new SecHttpError(404, "https://data.sec.gov/x")) });
    expect(await loadCompanyNumbers("SPY", noData)).toMatchObject({ status: "no_data" });

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = deps({ run: async () => Promise.reject(new Error("Supabase upsert failed: secret detail")) });
    const outcome = await loadCompanyNumbers("AAPL", broken);
    expect(outcome).toMatchObject({ status: "failed" });
    expect(JSON.stringify(outcome)).not.toContain("secret detail");
  });
});
