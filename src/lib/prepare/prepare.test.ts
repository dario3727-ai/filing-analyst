import { describe, expect, it } from "vitest";
import { NOT_LOADED, type LoadPlan } from "./plan.ts";
import { MAX_REPORTS, MAX_WAITS, prepareCompany, type PrepareIo, type Step } from "./prepare.ts";

const report = (year: number) => ({ year, form: "10-K" });
const later = () => new Promise<void>((r) => setTimeout(r, 1));

/** A fake site: keeps what is loaded, so each plan follows from the calls before it. */
function site(start: Partial<LoadPlan>, overrides: Partial<PrepareIo> = {}, afterNumbers: LoadPlan = { numbers: false, inUse: [], reports: [report(2025), report(2024)], pairs: 0, intro: true }) {
  let plan: LoadPlan = { numbers: false, inUse: [report(2025), report(2024)], reports: [], pairs: 0, intro: false, ...start };
  const calls: string[] = [];
  const io: PrepareIo = {
    plan: async () => plan,
    numbers: async () => {
      calls.push("numbers");
      if (plan.numbers) plan = afterNumbers;
      return { status: "loaded" };
    },
    report: async (year) => {
      calls.push(`report ${year}`);
      await later();
      const left = plan.reports.filter((r) => r.year !== year);
      const inUse = [...plan.inUse, report(year)];
      plan = { ...plan, inUse, reports: left, pairs: inUse.length > 1 ? 1 : 0 };
      calls.push(`saved ${year}`);
      return { status: "done", year };
    },
    compare: async () => {
      calls.push("compare");
      plan = { ...plan, pairs: 0 };
      return { status: "done", pair: [2024, 2025], remaining: 0 };
    },
    intro: async () => {
      calls.push("intro");
      plan = { ...plan, intro: false };
      return { status: "done" };
    },
    sleep: async () => {},
    now: () => 0,
    ...overrides,
  };
  const seen: Step[][] = [];
  return { io, calls, seen, run: () => prepareCompany(io, (s) => seen.push(s)), setPlan: (p: Partial<LoadPlan>) => (plan = { ...plan, ...p }) };
}
const states = (steps: Step[]) => Object.fromEntries(steps.map((s) => [s.id, s.state]));

describe("prepareCompany", () => {
  it("loads a new company in order, writing the intro beside the second report", async () => {
    const s = site(NOT_LOADED);
    expect(await s.run()).toEqual({ opened: true, problems: [] });
    expect(s.calls).toEqual(["numbers", "report 2025", "saved 2025", "intro", "report 2024", "saved 2024", "compare"]);
    const last = s.seen.at(-1)!;
    expect(new Set(last.map((x) => x.state))).toEqual(new Set(["done"]));
    expect(last.map((x) => x.label)).toContain("FY2024 10-K");
    // The list is complete from the start.
    expect(s.seen[0]).toHaveLength(last.length);
  });

  it("doesn't finish before the intro does", async () => {
    let introDone = false;
    const s = site(NOT_LOADED, {
      intro: async () => {
        for (let i = 0; i < 20; i++) await later();
        introDone = true;
        return { status: "done" };
      },
    });
    await s.run();
    expect(introDone).toBe(true);
  });

  it("loads only what is missing", async () => {
    const s = site({ intro: true });
    expect(await s.run()).toEqual({ opened: true, problems: [] });
    expect(s.calls).toEqual(["intro"]);
  });

  it("finishes a load that stopped after the newest report", async () => {
    const s = site({ inUse: [report(2025)], reports: [report(2024)] });
    await s.run();
    expect(s.calls).toEqual(["numbers", "report 2024", "saved 2024", "compare"]);
    expect(s.seen.at(-1)!.find((x) => x.id === "report-2")).toMatchObject({ label: "FY2024 10-K", state: "done" });
    expect(s.seen.at(-1)!.find((x) => x.id === "report-1")).toMatchObject({ label: "FY2025 10-K", state: "done" });
  });

  it("opens with what it has when a limit stops the downloads, and still writes the intro", async () => {
    const s = site(NOT_LOADED, { report: async () => ({ status: "limited", message: "Limit reached." }) });
    expect(await s.run()).toEqual({ opened: true, problems: ["Limit reached."] });
    expect(s.calls).toEqual(["numbers", "intro"]);
    expect(states(s.seen.at(-1)!)).toMatchObject({ numbers: "done", "report-1": "skipped", "report-2": "skipped", intro: "done", compare: "skipped" });
  });

  it("keeps the downloads when the intro or the comparison fails", async () => {
    const s = site(NOT_LOADED, {
      intro: async () => ({ status: "failed", message: "No intro." }),
      compare: async () => ({ status: "failed", message: "No comparison." }),
    });
    expect(await s.run()).toEqual({ opened: true, problems: ["No intro.", "No comparison."] });
  });

  it("tries the report before one that can't be read, a limited number of times", async () => {
    let year = 2025;
    const s = site(NOT_LOADED, {
      report: async (y) => {
        year = y - 1;
        s.setPlan({ reports: [report(year), report(year - 1)] });
        return { status: "unreadable", message: "Can't be read." };
      },
    });
    expect(await s.run()).toEqual({ opened: true, problems: [] });
    expect(year).toBe(2025 - MAX_REPORTS);
  });

  it("waits while another visitor loads the same part, but not forever", async () => {
    let asks = 0;
    const s = site({ intro: true }, { intro: async () => (++asks < 4 ? { status: "busy" } : { status: "done" }) });
    expect(await s.run()).toEqual({ opened: true, problems: [] });
    expect(asks).toBe(4);

    asks = 0;
    const stuck = site({ intro: true }, { intro: async () => (asks++, { status: "busy" }) });
    expect(await stuck.run()).toMatchObject({ opened: true, problems: [expect.stringMatching(/longer than usual/)] });
    expect(asks).toBe(MAX_WAITS + 1);
  });

  it("doesn't open a company without numbers, and says whether that's an answer or an error", async () => {
    const fund = site(NOT_LOADED, { numbers: async () => ({ status: "no_data", message: "SPY is a fund." }) });
    expect(await fund.run()).toEqual({ opened: false, kind: "info", message: "SPY is a fund." });
    const down = site(NOT_LOADED, { numbers: async () => ({ status: "failed", message: "Try again." }) });
    expect(await down.run()).toEqual({ opened: false, kind: "error", message: "Try again." });
  });

  it("says when there is no second report", async () => {
    const s = site(NOT_LOADED, {}, { numbers: false, inUse: [], reports: [report(2025)], pairs: 0, intro: false });
    await s.run();
    expect(states(s.seen.at(-1)!)).toMatchObject({ "report-1": "done", "report-2": "skipped", compare: "skipped" });
  });

  it("stops when a load that was cut off can't get the numbers this time either", async () => {
    // The company is saved, so its plan doesn't ask for numbers; the server knows there are none.
    const s = site({ inUse: [], reports: [report(2025), report(2024)] }, { numbers: async () => ({ status: "limited", message: "No." }) });
    expect(await s.run()).toEqual({ opened: false, kind: "error", message: "No." });
    expect(s.calls).toEqual([]);
  });
});
