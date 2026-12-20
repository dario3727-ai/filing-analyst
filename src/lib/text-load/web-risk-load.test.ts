import { describe, expect, it, vi } from "vitest";
import { compareNext, comparisonCounts, pendingPairs, STALE_RISK_RUN_MS, type PairState, type WebRiskLoadDeps } from "./web-risk-load.ts";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const IMO = { id: 7, name: "IMPERIAL OIL LTD", ticker: "IMO", downloaded: [2023, 2024, 2025] };
const state = (fromYear: number, rows: number, extra: Partial<PairState> = {}): PairState => ({
  fromYear,
  toYear: fromYear + 1,
  rows,
  unsummarized: 0,
  compared: rows > 0,
  ...extra,
});
const RESULT = { summaries: 18, reused: 0, failed: 0, costUsd: 0.0045 };

function deps(over: Partial<WebRiskLoadDeps> = {}): WebRiskLoadDeps & { run: ReturnType<typeof vi.fn> } {
  return {
    config: { enabled: true, dailyLimit: 20 },
    visitor: "v1",
    company: async () => IMO,
    pairStates: async () => [],
    runningSince: async () => null,
    countSince: async () => 0,
    nowMs: () => NOW,
    ...over,
    run: vi.fn(over.run ?? (async () => RESULT)),
  };
}

describe("pendingPairs", () => {
  it("lists back-to-back pairs in the newest unbroken run, newest first", () => {
    expect(pendingPairs([2019, 2023, 2024, 2025], [])).toEqual([
      [2024, 2025],
      [2023, 2024],
    ]);
    expect(pendingPairs([2025], [])).toEqual([]);
  });

  it("skips compared pairs, even ones with no risks to compare, but retries missing summaries", () => {
    expect(pendingPairs([2023, 2024, 2025], [state(2024, 30), state(2023, 0, { compared: true })])).toEqual([]);
    expect(pendingPairs([2023, 2024, 2025], [state(2024, 30, { unsummarized: 2 }), state(2023, 25)])).toEqual([[2024, 2025]]);
  });
});

describe("compareNext", () => {
  it("compares the newest pending pair and says how many remain", async () => {
    const d = deps();
    expect(await compareNext("IMO", d)).toEqual({ status: "done", pair: [2024, 2025], remaining: 1, result: RESULT });
    expect(d.run).toHaveBeenCalledWith(IMO, [2024, 2025], "v1");
  });

  it("answers done with nothing left, even when switched off", async () => {
    const d = deps({ pairStates: async () => [state(2023, 20), state(2024, 22)], config: { enabled: false, dailyLimit: 20 } });
    expect(await compareNext("IMO", d)).toEqual({ status: "done", pair: null, remaining: 0 });
    expect(d.run).not.toHaveBeenCalled();
  });

  it("refuses when off, busy, or over the daily cap (twice the 10-K cap)", async () => {
    expect(await compareNext("IMO", deps({ config: { enabled: false, dailyLimit: 20 } }))).toMatchObject({ status: "disabled" });
    expect(await compareNext("IMO", deps({ runningSince: async () => new Date(NOW - 10_000).toISOString() }))).toMatchObject({ status: "busy" });
    const stale = deps({ runningSince: async () => new Date(NOW - STALE_RISK_RUN_MS - 1).toISOString() });
    expect(await compareNext("IMO", stale)).toMatchObject({ status: "done" });
    const asked: string[] = [];
    const capped = deps({ countSince: async (since) => (asked.push(since), 40) });
    expect(await compareNext("IMO", capped)).toMatchObject({ status: "limited" });
    expect(asked).toEqual(["2026-12-20T00:00:00.000Z"]);
    expect(await compareNext("IMO", deps({ countSince: async () => 39 }))).toMatchObject({ status: "done" });
    expect(await compareNext("ZZZ", deps({ company: async () => null }))).toMatchObject({ status: "not_found" });
  });

  it("shares one run between simultaneous requests and hides error details", async () => {
    let finish: () => void = () => undefined;
    const d = deps({ run: () => new Promise((resolve) => (finish = () => resolve(RESULT))) });
    const a = compareNext("IMO", d);
    const b = compareNext("IMO", d);
    await vi.waitFor(() => expect(d.run).toHaveBeenCalled());
    finish();
    expect((await a).status).toBe("done");
    expect(await b).toEqual(await a);
    expect(d.run).toHaveBeenCalledOnce();

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const outcome = await compareNext("IMO", deps({ run: async () => Promise.reject(new Error("401 secret detail")) }));
    expect(outcome).toMatchObject({ status: "failed", message: expect.stringMatching(/FY2024 and FY2025/) });
    expect(JSON.stringify(outcome)).not.toContain("secret");
  });
});

describe("comparisonCounts", () => {
  it("records tokens and the cost rounded to a millionth of a dollar", () => {
    expect(comparisonCounts({ ...RESULT, costUsd: 0.00446213, rows: 40, inputTokens: 29232, outputTokens: 3078, seconds: 14.2 })).toEqual({
      rows: 40,
      summaries: 18,
      reused: 0,
      failed: 0,
      input_tokens: 29232,
      output_tokens: 3078,
      cost_usd: 0.004462,
      seconds: 14.2,
    });
    expect(comparisonCounts({ ...RESULT, costUsd: null, rows: 0, inputTokens: 0, outputTokens: 0, seconds: 1 })).not.toHaveProperty("cost_usd");
  });
});
