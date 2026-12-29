import { describe, expect, it, vi } from "vitest";
import { SecHttpError } from "@/lib/sec/client";
import { NO_ANNUAL_REPORT, NoAnnualReportError } from "@/lib/ingest/no-annual-report";
import {
  DEFAULT_DAILY_LOADS,
  DEFAULT_HOURLY_LOADS_PER_VISITOR,
  loadCompanyNumbers,
  REFRESH_AFTER_MS,
  STALE_RUN_MS,
  startOfUtcDay,
  webLoadConfig,
  type WebLoadDeps,
} from "@/lib/ingest/web-load";

const NOW = Date.parse("2026-12-18T12:00:00Z");
const ON = { enabled: true, dailyLimit: 100, hourlyPerVisitor: 10 };
const FRESH = new Date(NOW - 60_000).toISOString();
const OLD = new Date(NOW - REFRESH_AFTER_MS).toISOString();

function deps(over: Partial<WebLoadDeps> = {}): WebLoadDeps & { run: ReturnType<typeof vi.fn> } {
  return {
    config: ON,
    visitor: "v1",
    numbersUpdatedAt: async () => undefined,
    lastRun: async () => null,
    inSecList: async () => true,
    knownNoAnnualReport: async () => null,
    runningSince: async () => null,
    countLoadsSince: async () => 0,
    nearlyFull: async () => false,
    nowMs: () => NOW,
    ...over,
    run: vi.fn(over.run ?? (async () => undefined)),
  };
}

describe("loadCompanyNumbers", () => {
  it("runs a load for an SEC company that isn't loaded, tagged with the visitor", async () => {
    const d = deps();
    expect(await loadCompanyNumbers("AAPL", d)).toEqual({ status: "loaded" });
    expect(d.run).toHaveBeenCalledWith("AAPL", "v1", "first_load");
  });

  it("does nothing for a loaded company, and refuses tickers the SEC doesn't list", async () => {
    const loaded = deps({ numbersUpdatedAt: async () => FRESH });
    expect(await loadCompanyNumbers("TGT", loaded)).toEqual({ status: "loaded" });
    const unknown = deps({ inSecList: async () => false });
    expect(await loadCompanyNumbers("ZZZZQ", unknown)).toEqual({ status: "not_found" });
    expect(loaded.run).not.toHaveBeenCalled();
    expect(unknown.run).not.toHaveBeenCalled();
  });

  it("refuses new companies when storage is nearly full, but still refreshes old numbers", async () => {
    const first = deps({ nearlyFull: async () => true });
    expect(await loadCompanyNumbers("AAPL", first)).toMatchObject({ status: "full", message: expect.stringMatching(/nearly full/) });
    expect(first.run).not.toHaveBeenCalled();
    const old = deps({ nearlyFull: async () => true, numbersUpdatedAt: async () => OLD });
    expect(await loadCompanyNumbers("TGT", old)).toEqual({ status: "refreshed" });
  });

  it("answers 'loading' while another load of the company is recent, but not for a stale one", async () => {
    const recent = deps({ runningSince: async () => new Date(NOW - 30_000).toISOString() });
    expect(await loadCompanyNumbers("AAPL", recent)).toEqual({ status: "loading" });
    expect(recent.run).not.toHaveBeenCalled();

    const stale = deps({ runningSince: async () => new Date(NOW - STALE_RUN_MS - 1).toISOString() });
    expect(await loadCompanyNumbers("AAPL", stale)).toEqual({ status: "loaded" });
    expect(stale.run).toHaveBeenCalledOnce();
  });

  it("loads a company again when its load was cut off before the numbers were saved", async () => {
    const saved = { numbersUpdatedAt: async () => null };
    const failed = deps({ ...saved, lastRun: async () => ({ status: "failed", error: "Supabase upsert facts failed: TypeError: fetch failed" }) });
    expect(await loadCompanyNumbers("TSLA", failed)).toEqual({ status: "loaded" });
    expect(failed.run).toHaveBeenCalledWith("TSLA", "v1", "first_load");

    const died = deps({ ...saved, lastRun: async () => ({ status: "running", error: null }), runningSince: async () => new Date(NOW - STALE_RUN_MS).toISOString() });
    expect(await loadCompanyNumbers("TSLA", died)).toEqual({ status: "loaded" });
    expect(died.run).toHaveBeenCalledOnce();

    const going = deps({ ...saved, lastRun: async () => ({ status: "running", error: null }), runningSince: async () => FRESH });
    expect(await loadCompanyNumbers("TSLA", going)).toEqual({ status: "loading" });
    expect(going.run).not.toHaveBeenCalled();
  });

  it("doesn't load again when the SEC has no numbers to give", async () => {
    for (const run of [
      { status: "success", error: null },
      { status: "failed", error: "SEC returned HTTP 404 for https://data.sec.gov/x" },
      { status: "failed", error: `${NO_ANNUAL_REPORT}: It is a fund.` },
    ]) {
      const d = deps({ numbersUpdatedAt: async () => null, lastRun: async () => run });
      expect(await loadCompanyNumbers("SPY", d)).toEqual({ status: "loaded" });
      expect(d.run).not.toHaveBeenCalled();
    }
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

describe("guardrails", () => {
  it("switched off: no new loads, but loaded companies still answer 'loaded'", async () => {
    const off = deps({ config: { ...ON, enabled: false } });
    expect(await loadCompanyNumbers("AAPL", off)).toMatchObject({ status: "disabled" });
    expect(off.run).not.toHaveBeenCalled();
    expect(await loadCompanyNumbers("TGT", deps({ config: { ...ON, enabled: false }, numbersUpdatedAt: async () => FRESH }))).toEqual({
      status: "loaded",
    });
  });

  it("limits one visitor's loads per rolling hour", async () => {
    const asked: [string, string | undefined][] = [];
    const d = deps({
      countLoadsSince: async (since, visitor) => {
        asked.push([since, visitor]);
        return visitor === "v1" ? 10 : 0;
      },
    });
    const outcome = await loadCompanyNumbers("AAPL", d);
    expect(outcome).toMatchObject({ status: "limited", message: expect.stringMatching(/limit of 10 new companies per hour/) });
    expect(asked[0]).toEqual(["2026-12-18T11:00:00.000Z", "v1"]);
    expect(d.run).not.toHaveBeenCalled();
  });

  it("limits the whole site's loads per UTC day", async () => {
    const asked: [string, string | undefined][] = [];
    const d = deps({
      countLoadsSince: async (since, visitor) => {
        asked.push([since, visitor]);
        return visitor === undefined ? 100 : 3;
      },
    });
    expect(await loadCompanyNumbers("AAPL", d)).toMatchObject({ status: "limited", message: expect.stringMatching(/today/) });
    expect(asked[1]).toEqual(["2026-12-18T00:00:00.000Z", undefined]);
    expect(d.run).not.toHaveBeenCalled();
  });

  it("runs while both counts are under their caps", async () => {
    const d = deps({ countLoadsSince: async (_since, visitor) => (visitor === undefined ? 99 : 9) });
    expect(await loadCompanyNumbers("AAPL", d)).toEqual({ status: "loaded" });
  });
});

describe("companies without a 10-K", () => {
  it("explains a fund or foreign filer the run turned away", async () => {
    const d = deps({ run: async () => Promise.reject(new NoAnnualReportError("foreign", "TAIWAN SEMICONDUCTOR")) });
    expect(await loadCompanyNumbers("TSM", d)).toEqual({
      status: "no_data",
      message: expect.stringMatching(/^TAIWAN SEMICONDUCTOR is a foreign company/),
    });
  });

  it("repeats a recent explanation without running again or counting toward the caps", async () => {
    const counted = vi.fn(async () => 0);
    const d = deps({ knownNoAnnualReport: async () => "SPY is a fund.", countLoadsSince: counted });
    expect(await loadCompanyNumbers("SPY", d)).toEqual({ status: "no_data", message: "SPY is a fund." });
    expect(d.run).not.toHaveBeenCalled();
    expect(counted).not.toHaveBeenCalled();
  });
});

describe("refreshing old numbers", () => {
  it("leaves numbers under a week old alone, and companies with no numbers at all", async () => {
    const fresh = deps({ numbersUpdatedAt: async () => new Date(NOW - REFRESH_AFTER_MS + 1).toISOString() });
    expect(await loadCompanyNumbers("TGT", fresh)).toEqual({ status: "loaded" });
    const empty = deps({ numbersUpdatedAt: async () => null });
    expect(await loadCompanyNumbers("SPY", empty)).toEqual({ status: "loaded" });
    expect(fresh.run).not.toHaveBeenCalled();
    expect(empty.run).not.toHaveBeenCalled();
  });

  it("refreshes numbers a week old, as a refresh tagged with the visitor", async () => {
    const d = deps({ numbersUpdatedAt: async () => OLD });
    expect(await loadCompanyNumbers("TGT", d)).toEqual({ status: "refreshed" });
    expect(d.run).toHaveBeenCalledWith("TGT", "v1", "refresh");
  });

  it("keeps the stored numbers, without a refusal, when loading is off, capped or already running", async () => {
    const cases: Partial<WebLoadDeps>[] = [
      { config: { ...ON, enabled: false } },
      { countLoadsSince: async (_s, visitor) => (visitor === undefined ? 0 : 10) },
      { countLoadsSince: async (_s, visitor) => (visitor === undefined ? 100 : 0) },
      { runningSince: async () => new Date(NOW - 10_000).toISOString() },
    ];
    for (const over of cases) {
      const d = deps({ numbersUpdatedAt: async () => OLD, ...over });
      expect(await loadCompanyNumbers("TGT", d)).toEqual({ status: "loaded" });
      expect(d.run).not.toHaveBeenCalled();
    }
  });

  it("a failed refresh still shows the stored numbers", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const d = deps({ numbersUpdatedAt: async () => OLD, run: async () => Promise.reject(new Error("SEC down")) });
    expect(await loadCompanyNumbers("TGT", d)).toEqual({ status: "loaded" });
  });
});

describe("webLoadConfig", () => {
  it("is off with default caps unless configured", () => {
    expect(webLoadConfig({})).toEqual({
      enabled: false,
      dailyLimit: DEFAULT_DAILY_LOADS,
      hourlyPerVisitor: DEFAULT_HOURLY_LOADS_PER_VISITOR,
    });
  });

  it("reads the switch and positive whole-number caps, ignoring anything else", () => {
    expect(webLoadConfig({ WEB_LOADS_ENABLED: " TRUE ", WEB_LOAD_DAILY_LIMIT: "20", WEB_LOAD_HOURLY_PER_VISITOR: "3" })).toEqual({
      enabled: true,
      dailyLimit: 20,
      hourlyPerVisitor: 3,
    });
    expect(webLoadConfig({ WEB_LOADS_ENABLED: "yes", WEB_LOAD_DAILY_LIMIT: "-5", WEB_LOAD_HOURLY_PER_VISITOR: "2.5" })).toEqual({
      enabled: false,
      dailyLimit: DEFAULT_DAILY_LOADS,
      hourlyPerVisitor: DEFAULT_HOURLY_LOADS_PER_VISITOR,
    });
  });
});

describe("startOfUtcDay", () => {
  it("is midnight UTC of the same day", () => {
    expect(startOfUtcDay(Date.parse("2026-12-18T23:59:59Z"))).toBe("2026-12-18T00:00:00.000Z");
  });
});
