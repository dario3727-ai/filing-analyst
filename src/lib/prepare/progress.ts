/**
 * How far a company's load is, for the bar at the top of the page (decisions
 * 2026-12-27). An estimate: each part counts for the time it usually takes,
 * and a running part fills up quickly at first and then slower, so the bar
 * keeps moving but never claims a part is finished before it is. Pure.
 */
import type { Step } from "./prepare.ts";

/** Median seconds per part, measured on website loads (ingestion_runs, 2026-12-27). */
export const TYPICAL_SECONDS: Record<Step["kind"], number> = { numbers: 10, report: 23, intro: 23, compare: 14 };

/** 0–100. Parts that turned out not to be needed don't count; 100 only when nothing is left. */
export function percentLoaded(steps: readonly Step[], nowMs: number): number {
  let done = 0;
  let total = 0;
  for (const s of steps) {
    const finished = s.state === "done" || s.state === "skipped";
    // Finished without running: it was there already, or there was nothing to load.
    if (finished && s.startedAt === undefined) continue;
    const typical = TYPICAL_SECONDS[s.kind];
    total += typical;
    if (finished) done += typical;
    else if (s.state === "running" && s.startedAt !== undefined) {
      const seconds = Math.max(0, (nowMs - s.startedAt) / 1000);
      // Two thirds at the typical time, never quite all.
      done += typical * (1 - Math.exp((-1.1 * seconds) / typical));
    }
  }
  if (steps.every((s) => s.state === "done" || s.state === "skipped")) return 100;
  return total === 0 ? 0 : Math.min(99, Math.floor((100 * done) / total));
}

/** A part running this many times its usual time is late; any guess would be made up. */
const LATE = 3;

/**
 * Seconds until the page opens, going by the usual time of each part. The
 * intro runs beside the second report and the comparison, so only the longer
 * of the two counts. Null before the first part has started.
 */
export function secondsLeft(steps: readonly Step[], nowMs: number): number | null {
  if (steps.every((s) => s.startedAt === undefined)) return null;
  const left = (id: string) => {
    const s = steps.find((x) => x.id === id);
    if (!s || s.state === "done" || s.state === "skipped") return 0;
    const ran = s.state === "running" && s.startedAt !== undefined ? Math.max(0, (nowMs - s.startedAt) / 1000) : 0;
    return Math.max(TYPICAL_SECONDS[s.kind] - ran, 1);
  };
  return left("numbers") + left("report-1") + Math.max(left("intro"), left("report-2") + left("compare"));
}

/** The estimate in words, in steps of ten seconds: it is one, not a countdown. */
export function timeLeft(steps: readonly Step[], nowMs: number): string {
  const late = steps.some((s) => s.state === "running" && s.startedAt !== undefined && nowMs - s.startedAt > LATE * 1000 * TYPICAL_SECONDS[s.kind]);
  if (late) return "Taking longer than usual";
  const seconds = secondsLeft(steps, nowMs);
  if (seconds === null) return "Estimating time left";
  if (seconds > 50) {
    const minutes = Math.max(1, Math.round(seconds / 60));
    return minutes === 1 ? "About a minute left" : `About ${minutes} minutes left`;
  }
  return seconds > 10 ? `About ${Math.ceil(seconds / 10) * 10} seconds left` : "A few seconds left";
}
