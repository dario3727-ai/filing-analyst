/**
 * The loads running in this browser tab, one per company. Kept outside the
 * page, so leaving a company's page doesn't stop its load and coming back
 * joins it; the bar at the top (load-bar.tsx) shows them on every page
 * (decisions 2026-12-27). A visitor can cancel one: no further part is asked
 * for, and what the server is doing already is finished and kept, so starting
 * again continues from there (decisions 2026-12-29).
 */
import type { LoadPlan } from "./plan.ts";
import { FIRST_STEPS, prepareCompany, type PrepareIo, type PrepareResult, type Step } from "./prepare.ts";

/** One load as the page and the bar show it. Replaced, never changed, so React sees each update. */
export interface Load {
  ticker: string;
  name: string;
  steps: Step[];
  state: "running" | "ready" | "failed";
  /** Its page has opened, or said why it can't: nothing left to announce. */
  seen: boolean;
}

/** A finished load keeps its steps, so the bar stays up until the page behind it has opened. */
let loads: readonly Load[] = [];
const results = new Map<string, Promise<PrepareResult>>();
const cancels = new Map<string, () => void>();
const listeners = new Set<() => void>();

function update(ticker: string, change: Partial<Load>) {
  loads = loads.map((l) => (l.ticker === ticker ? { ...l, ...change } : l));
  listeners.forEach((l) => l());
}

/** For useSyncExternalStore: called whenever any load moves on. */
export function subscribeToLoads(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const currentLoads = (): readonly Load[] => loads;
const NONE: readonly Load[] = [];
/** On the server there are no loads. */
export const noLoads = (): readonly Load[] => NONE;

/** Whether a company other than the one being viewed is still loading. */
export function isLoadingElsewhere(all: readonly Load[], viewed: string): boolean {
  return all.some((l) => l.state === "running" && l.ticker !== viewed);
}

/**
 * Starts loading a company, or joins the load already running. One that
 * finished while the visitor was on another page answers at once.
 */
export function startLoad(ticker: string, name: string, io?: PrepareIo): Promise<PrepareResult> {
  const current = loads.find((l) => l.ticker === ticker);
  if (current && (current.state === "running" || (current.state === "ready" && !current.seen))) return results.get(ticker)!;
  loads = [...loads.filter((l) => l.ticker !== ticker), { ticker, name, steps: FIRST_STEPS, state: "running", seen: false }];
  const cancel = new AbortController();
  const cancelled = new Promise<PrepareResult>((resolve) => cancel.signal.addEventListener("abort", () => resolve(CANCELLED)));
  cancels.set(ticker, () => cancel.abort());
  const run = prepareCompany(untilCancelled(io ?? browserIo(ticker, cancel.signal), cancel.signal), (steps) => update(ticker, { steps }))
    .catch((): PrepareResult => ({ opened: false, kind: "error", message: UNREACHABLE }))
    .then((r) => {
      update(ticker, { state: r.opened ? "ready" : "failed" });
      return r;
    });
  const result = Promise.race([run, cancelled]);
  results.set(ticker, result);
  return result;
}

/** Stops a running load: it leaves the list, and whoever waits for it hears it was cancelled. */
export function cancelLoad(ticker: string): void {
  if (!loads.some((l) => l.ticker === ticker && l.state === "running")) return;
  loads = loads.filter((l) => l.ticker !== ticker);
  results.delete(ticker);
  cancels.get(ticker)?.();
  listeners.forEach((l) => l());
}

/** The visitor has seen how this company's load ended, or dismissed it. */
export function markSeen(ticker: string): void {
  if (loads.some((l) => l.ticker === ticker && l.state !== "running" && !l.seen)) update(ticker, { seen: true });
}

const UNREACHABLE = "Couldn't reach the server. Check your connection and reload the page.";

const CANCELLED: PrepareResult = { opened: false, kind: "cancelled", message: "Download canceled. What was loaded so far is saved." };

/** The same requests, but after a cancel none is sent and none answers: the load just stops where it is. */
function untilCancelled(io: PrepareIo, signal: AbortSignal): PrepareIo {
  const never = <T>() => new Promise<T>(() => {});
  const guard =
    <A extends unknown[], T>(ask: (...args: A) => Promise<T>) =>
    async (...args: A): Promise<T> => {
      if (signal.aborted) return never();
      try {
        const answer = await ask(...args);
        return signal.aborted ? never() : answer;
      } catch (error) {
        if (signal.aborted) return never();
        throw error;
      }
    };
  return { plan: guard(io.plan), numbers: guard(io.numbers), report: guard(io.report), compare: guard(io.compare), intro: guard(io.intro), sleep: guard(io.sleep), now: io.now };
}

function browserIo(ticker: string, signal: AbortSignal): PrepareIo {
  const base = `/api/companies/${encodeURIComponent(ticker)}`;
  /** Every route answers with an outcome, whatever the HTTP status; no answer at all counts as failed. */
  async function post<T>(path: string, body?: unknown): Promise<T | { status: "failed"; message: string }> {
    try {
      const response = await fetch(`${base}/${path}`, {
        method: "POST",
        signal,
        ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      });
      return (await response.json()) as T;
    } catch {
      return { status: "failed", message: UNREACHABLE };
    }
  }
  return {
    async plan() {
      const response = await fetch(`${base}/plan`, { signal });
      if (!response.ok) throw new Error(`plan: HTTP ${response.status}`);
      return (await response.json()) as LoadPlan;
    },
    numbers: () => post("load"),
    report: (year, years) => post("text-load", { year, years }),
    compare: () => post("risk-load"),
    intro: () => post("intro"),
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}
