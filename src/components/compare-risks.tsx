"use client";

/**
 * Runs the What changed comparisons for a company (phase 2, step 4;
 * decisions 2026-12-20): asks the server for one pair of years at a time
 * until none remain. Used by the download picker after its downloads, and
 * by the Compare button where a pair of shown years has no comparison yet
 * (a failed or stopped run, or years downloaded earlier).
 */
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { RiskLoadOutcome } from "@/lib/text-load/web-risk-load";
import { estimateTextLoad, formatUsd } from "@/lib/text-load/estimate";

/** Hard cap on requests per click: 4 pairs (5 years) plus a retry. */
const MAX_COMPARE_REQUESTS = 6;

export type CompareResult = { ok: true; costUsd: number; pairs: number } | { ok: false; message: string; costUsd: number; pairs: number };

export async function runComparisons(ticker: string, onPair: (done: number, remaining: number | null) => void): Promise<CompareResult> {
  let costUsd = 0;
  let pairs = 0;
  for (let i = 0; i < MAX_COMPARE_REQUESTS; i++) {
    onPair(pairs, null);
    let outcome: RiskLoadOutcome;
    try {
      const response = await fetch(`/api/companies/${encodeURIComponent(ticker)}/risk-load`, { method: "POST" });
      outcome = (await response.json()) as RiskLoadOutcome;
    } catch {
      outcome = { status: "failed", message: "Couldn't reach the server. Check your connection and try again." };
    }
    if (outcome.status !== "done") return { ok: false, message: outcome.message, costUsd, pairs };
    if (outcome.pair === null) break;
    pairs++;
    costUsd += outcome.result?.costUsd ?? 0;
    onPair(pairs, outcome.remaining);
    if (outcome.remaining === 0) break;
  }
  return { ok: true, costUsd, pairs };
}

/** The button shown in What changed when shown years have no comparison yet. */
export function CompareRisks({ ticker, missing }: { ticker: string; missing: [number, number][] }) {
  const router = useRouter();
  const [state, setState] = useState<{ running: boolean; done: number; message: string | null }>({ running: false, done: 0, message: null });
  const label = missing.map(([from, to]) => `FY${from} → FY${to}`).join(", ");
  const typical = estimateTextLoad([...new Set(missing.flat())]).claudeCost.typical;

  async function compare() {
    setState({ running: true, done: 0, message: null });
    const result = await runComparisons(ticker, (done) => setState((s) => ({ ...s, done })));
    if (!result.ok) setState({ running: false, done: result.pairs, message: result.message });
    if (result.pairs > 0) router.refresh();
    else if (result.ok) setState({ running: false, done: 0, message: null });
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="text-gray-700">
        No comparison yet for {label}. Claude Haiku summarizes each changed risk, for about {formatUsd(typical)}.
      </p>
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={state.running}
          onClick={() => void compare()}
          className="min-h-11 rounded-full bg-black px-5 font-medium text-white disabled:bg-gray-500"
        >
          Compare the risk factors
        </button>
        {state.running && (
          <span className="flex items-center gap-2" role="status">
            <span className="inline-block size-3 animate-spin rounded-full border-2 border-gray-300 border-t-gray-700" aria-hidden />
            Comparing ({state.done} of {missing.length} done)…
          </span>
        )}
      </div>
      {state.message && <p className="text-red-700">{state.message}</p>}
    </div>
  );
}
