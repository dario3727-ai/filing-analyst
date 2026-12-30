/**
 * Loads everything a company's page needs, in order (decisions 2026-12-27):
 *
 *   numbers → newest report ─┬→ report before it → risk factor comparison
 *                            └→ intro
 *
 * The intro reads the saved newest report, so it runs beside the second
 * download instead of after it, and nothing is downloaded twice. Each part
 * is one request to the server, which checks every limit again. Finished
 * parts are stored, so a load that stops continues where it was.
 *
 * Anything but the numbers can fail without failing the page: it opens with
 * what there is, and `problems` says what is missing. Runs in the browser;
 * the requests and the clock are passed in, so it is tested with fakes.
 */
import type { LoadOutcome } from "../ingest/web-load.ts";
import type { IntroOutcome } from "../intro/web-intro-load.ts";
import type { RiskLoadOutcome } from "../text-load/web-risk-load.ts";
import type { TextLoadOutcome } from "../text-load/web-text-load.ts";
import type { LoadPlan, PlanReport } from "./plan.ts";

export interface PrepareIo {
  /** What is missing now; asked again after each part that can change it. */
  plan(): Promise<LoadPlan>;
  numbers(): Promise<LoadOutcome>;
  report(year: number, years: number[]): Promise<TextLoadOutcome>;
  compare(): Promise<RiskLoadOutcome>;
  intro(): Promise<IntroOutcome>;
  sleep(ms: number): Promise<void>;
  now(): number;
}

export type StepState = "waiting" | "running" | "done" | "skipped";

export interface Step {
  id: string;
  kind: "numbers" | "report" | "compare" | "intro";
  label: string;
  state: StepState;
  /** When it began (ms); none for a part that never had to run. */
  startedAt?: number;
}

export type PrepareResult =
  | { opened: true; problems: string[] }
  /** The company itself couldn't be loaded. "info": an answer (a fund), not something that went wrong. "cancelled": by the visitor (jobs.ts). */
  | { opened: false; kind: "error" | "info" | "cancelled"; message: string };

/** While another visitor loads the same part, ask again this often, and at most this many times (3 minutes). */
export const WAIT_MS = 3000;
export const MAX_WAITS = 60;
/** Downloads tried per load: the two reports, and one more when one can't be read. */
export const MAX_REPORTS = 3;
/** Comparisons run per load. */
const MAX_PAIRS = 6;

/** The whole list, shown from the start so it doesn't grow while loading. */
export const FIRST_STEPS: Step[] = [
  { id: "numbers", kind: "numbers", label: "Numbers from the SEC", state: "running" },
  { id: "report-1", kind: "report", label: "Newest annual report", state: "waiting" },
  { id: "report-2", kind: "report", label: "The annual report before it", state: "waiting" },
  { id: "intro", kind: "intro", label: "Introduction", state: "waiting" },
  { id: "compare", kind: "compare", label: "Changes to the risk factors", state: "waiting" },
];

export async function prepareCompany(io: PrepareIo, onSteps: (steps: Step[]) => void): Promise<PrepareResult> {
  let steps = FIRST_STEPS;
  const set = (id: string, change: Partial<Step>) => {
    steps = steps.map((s) => (s.id === id ? { ...s, ...(change.state === "running" ? { startedAt: io.now() } : {}), ...change } : s));
    onSteps(steps);
  };
  const problems: string[] = [];
  onSteps(steps);

  /** Repeats a request while the server says another one is already doing it. */
  async function untilFree<T extends { status: string }>(ask: () => Promise<T>, busy: T["status"]): Promise<T> {
    let outcome = await ask();
    for (let i = 0; i < MAX_WAITS && outcome.status === busy; i++) {
      await io.sleep(WAIT_MS);
      outcome = await ask();
    }
    return outcome;
  }

  // 1. The numbers. Also asked when reports are missing: numbers over a week old
  // are refreshed first, which can list reports Filer didn't know about. The server
  // refuses only when there are no numbers to show; stored ones always answer "loaded".
  let plan = await io.plan();
  if (plan.numbers || plan.reports.length > 0) {
    set("numbers", { state: "running" });
    const outcome = await untilFree(() => io.numbers(), "loading");
    if (outcome.status !== "loaded" && outcome.status !== "refreshed") {
      if (outcome.status === "no_data") return { opened: false, kind: "info", message: outcome.message };
      if (outcome.status === "not_found") return { opened: false, kind: "error", message: "The SEC doesn't list this ticker." };
      if (outcome.status === "loading") return { opened: false, kind: "error", message: "This is taking longer than usual. Reload the page to check again." };
      return { opened: false, kind: "error", message: outcome.message };
    }
    plan = await io.plan();
  }
  set("numbers", { state: "done" });

  // 2. The intro starts as soon as the newest report is saved, or can't be.
  let intro: Promise<void> | null = null;
  const startIntro = (wanted: boolean) => {
    if (intro) return;
    if (!wanted) {
      set("intro", { state: plan.intro ? "skipped" : "done" });
      intro = Promise.resolve();
      return;
    }
    set("intro", { state: "running" });
    intro = untilFree(() => io.intro(), "busy").then((outcome) => {
      const done = outcome.status === "done";
      if (outcome.status === "busy") problems.push("The introduction is taking longer than usual. Reload the page in a minute.");
      else if (!done && outcome.status !== "disabled") problems.push(outcome.message);
      set("intro", { state: done ? "done" : "skipped" });
    });
  };

  // 3. The reports, newest first.
  const label = (r: PlanReport) => `FY${r.year} ${r.form}`;
  const slots = ["report-1", "report-2"];
  // Rows of reports in use already are done.
  let slot = Math.min(plan.inUse.length, slots.length);
  slots.slice(0, slot).forEach((id, i) => set(id, { label: label(plan.inUse[i]!), state: "done" }));
  const name = () => plan.reports.forEach((r, i) => slots[slot + i] && set(slots[slot + i]!, { label: label(r) }));
  name();
  for (let tries = 0; tries < MAX_REPORTS && plan.reports.length > 0 && slot < slots.length; tries++) {
    const next = plan.reports[0]!;
    const id = slots[slot]!;
    set(id, { label: label(next), state: "running" });
    const outcome = await untilFree(() => io.report(next.year, plan.reports.map((r) => r.year)), "busy");
    if (outcome.status === "done") {
      set(id, { state: "done" });
      slot++;
      plan = { ...plan, reports: plan.reports.slice(1) };
      startIntro(plan.intro);
    } else if (outcome.status === "unreadable") {
      // The page says why at its year tile; try the report before it.
      plan = await io.plan();
      name();
    } else {
      problems.push(outcome.message);
      break;
    }
  }
  for (const id of slots.slice(slot)) set(id, { state: "skipped" });
  startIntro(plan.intro);

  // 4. The comparisons of the years now in use.
  plan = await io.plan();
  // With one report in use there is nothing to compare.
  let compared = plan.inUse.length > 1;
  if (plan.pairs > 0) {
    set("compare", { state: "running" });
    for (let i = 0; i < MAX_PAIRS; i++) {
      const outcome = await untilFree(() => io.compare(), "busy");
      if (outcome.status !== "done") {
        problems.push(outcome.message);
        compared = false;
        break;
      }
      if (outcome.remaining === 0) break;
    }
  }
  set("compare", { state: compared ? "done" : "skipped" });

  await intro;
  return { opened: true, problems: [...new Set(problems)] };
}
