import { describe, expect, it } from "vitest";
import { startLoad, stepsOf, subscribeToLoads } from "./jobs.ts";
import type { PrepareIo } from "./prepare.ts";

function io(plan: PrepareIo["plan"]): PrepareIo {
  const unexpected = () => Promise.reject(new Error("not expected"));
  return { plan, numbers: unexpected, report: unexpected, compare: unexpected, intro: unexpected, sleep: async () => {} };
}
const nothingMissing = { numbers: false, inUse: [], reports: [], pairs: 0, intro: false };

describe("startLoad", () => {
  it("runs one load per company, however often it is asked", async () => {
    let plans = 0;
    const fake = io(async () => (plans++, nothingMissing));
    let changes = 0;
    const stop = subscribeToLoads(() => changes++);
    const first = startLoad("AAA", fake);
    expect(startLoad("AAA", fake)).toBe(first);
    expect(stepsOf("AAA").length).toBeGreaterThan(0);
    expect(await first).toEqual({ opened: true, problems: [] });
    expect(plans).toBe(2);
    expect(changes).toBeGreaterThan(0);
    // The finished list stays up until the page opens; a later load starts afresh.
    expect(stepsOf("AAA")[0]).toMatchObject({ state: "done" });
    stop();
    expect(startLoad("AAA", fake)).not.toBe(first);
  });

  it("answers with an error, and can be started again, when the server can't be reached", async () => {
    expect(await startLoad("BBB", io(() => Promise.reject(new Error("offline"))))).toMatchObject({ opened: false, kind: "error" });
    expect(await startLoad("BBB", io(async () => nothingMissing))).toMatchObject({ opened: true });
  });
});
