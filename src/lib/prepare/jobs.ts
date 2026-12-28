/**
 * The loads running in this browser tab, one per company. Kept outside the
 * page, so leaving a company's page doesn't stop its load and coming back
 * joins it (decisions 2026-12-27).
 */
import type { LoadPlan } from "./plan.ts";
import { FIRST_STEPS, prepareCompany, type PrepareIo, type PrepareResult, type Step } from "./prepare.ts";

interface Job {
  running: boolean;
  steps: Step[];
  result: Promise<PrepareResult>;
}

/** A finished load keeps its steps, so the list stays up until the page behind it has opened. */
const jobs = new Map<string, Job>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** For useSyncExternalStore: called whenever any load moves on. */
export function subscribeToLoads(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const stepsOf = (ticker: string): Step[] => jobs.get(ticker)?.steps ?? FIRST_STEPS;

/** Starts loading a company, or joins the load already running. */
export function startLoad(ticker: string, io: PrepareIo = browserIo(ticker)): Promise<PrepareResult> {
  const current = jobs.get(ticker);
  if (current?.running) return current.result;
  const job: Job = { running: true, steps: FIRST_STEPS, result: Promise.resolve({ opened: true, problems: [] }) };
  jobs.set(ticker, job);
  job.result = prepareCompany(io, (steps) => {
    job.steps = steps;
    changed();
  })
    .catch((): PrepareResult => ({ opened: false, kind: "error", message: UNREACHABLE }))
    .finally(() => {
      job.running = false;
    });
  return job.result;
}

const UNREACHABLE = "Couldn't reach the server. Check your connection and reload the page.";

function browserIo(ticker: string): PrepareIo {
  const base = `/api/companies/${encodeURIComponent(ticker)}`;
  /** Every route answers with an outcome, whatever the HTTP status; no answer at all counts as failed. */
  async function post<T>(path: string, body?: unknown): Promise<T | { status: "failed"; message: string }> {
    try {
      const response = await fetch(`${base}/${path}`, {
        method: "POST",
        ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      });
      return (await response.json()) as T;
    } catch {
      return { status: "failed", message: UNREACHABLE };
    }
  }
  return {
    async plan() {
      const response = await fetch(`${base}/plan`);
      if (!response.ok) throw new Error(`plan: HTTP ${response.status}`);
      return (await response.json()) as LoadPlan;
    },
    numbers: () => post("load"),
    report: (year, years) => post("text-load", { year, years }),
    compare: () => post("risk-load"),
    intro: () => post("intro"),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}
