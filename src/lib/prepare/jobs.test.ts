import { describe, expect, it } from "vitest";
import { currentLoads, markSeen, startLoad, subscribeToLoads, isLoadingElsewhere, type Load } from "./jobs.ts";
import type { PrepareIo } from "./prepare.ts";

function io(plan: PrepareIo["plan"]): PrepareIo {
  const unexpected = () => Promise.reject(new Error("not expected"));
  return { plan, numbers: unexpected, report: unexpected, compare: unexpected, intro: unexpected, sleep: async () => {}, now: () => 0 };
}
const nothingMissing = { numbers: false, inUse: [], reports: [], pairs: 0, intro: false };
const load = (ticker: string) => currentLoads().find((l) => l.ticker === ticker);

describe("startLoad", () => {
  it("runs one load per company, however often it is asked", async () => {
    let plans = 0;
    const fake = io(async () => (plans++, nothingMissing));
    let changes = 0;
    const stop = subscribeToLoads(() => changes++);
    const first = startLoad("AAA", "Triple A", fake);
    expect(startLoad("AAA", "Triple A", fake)).toBe(first);
    expect(load("AAA")).toMatchObject({ name: "Triple A", state: "running", seen: false });
    expect(await first).toEqual({ opened: true, problems: [] });
    expect(plans).toBe(2);
    expect(changes).toBeGreaterThan(0);
    stop();
  });

  it("keeps a load that finished on another page until it is seen, then starts afresh", async () => {
    const fake = io(async () => nothingMissing);
    const first = startLoad("CCC", "Triple C", fake);
    markSeen("CCC"); // still running: nothing to have seen yet
    await first;
    expect(load("CCC")).toMatchObject({ state: "ready", seen: false });
    expect(startLoad("CCC", "Triple C", fake)).toBe(first);
    markSeen("CCC");
    expect(load("CCC")).toMatchObject({ seen: true });
    // The finished list stays up until the page opens.
    expect(load("CCC")!.steps[0]).toMatchObject({ state: "done" });
    expect(startLoad("CCC", "Triple C", fake)).not.toBe(first);
  });

  it("answers with an error, and can be started again, when the server can't be reached", async () => {
    expect(await startLoad("BBB", "Triple B", io(() => Promise.reject(new Error("offline"))))).toMatchObject({ opened: false, kind: "error" });
    expect(load("BBB")).toMatchObject({ state: "failed" });
    expect(await startLoad("BBB", "Triple B", io(async () => nothingMissing))).toMatchObject({ opened: true });
  });
});

describe("isLoadingElsewhere", () => {
  const load = (ticker: string, state: Load["state"]): Load => ({ ticker, name: ticker, steps: [], state, seen: false });

  it("counts only other companies that are still loading", () => {
    expect(isLoadingElsewhere([load("DB", "running")], "WMT")).toBe(true);
    expect(isLoadingElsewhere([load("DB", "running")], "DB")).toBe(false);
    expect(isLoadingElsewhere([load("DB", "ready"), load("SHEL", "failed")], "WMT")).toBe(false);
    expect(isLoadingElsewhere([], "WMT")).toBe(false);
  });
});
