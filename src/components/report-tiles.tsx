"use client";

/**
 * Which annual reports Filer is using for this company, and adding more
 * (decisions 2026-12-27). One tile per fiscal year: black tiles are in use
 * and open the report; dashed ones can be added. Picking one says what it
 * would give, how long it takes and what it costs before anything starts.
 *
 * The browser asks the server for one report at a time, newest first, so
 * whatever finishes joins the reports in use; then for the comparisons.
 */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { defaultYears, estimateTextLoad, formatUsd, formatWait } from "@/lib/text-load/estimate";
import type { TextLoadOutcome } from "@/lib/text-load/web-text-load";
import { additionFor, type ReportTile } from "@/lib/web/report-tiles";
import { describeYears } from "@/lib/web/years";
import { runComparisons } from "./compare-risks";
import { SmallBookIcon, useFilingPanel } from "./filing-panel";

interface Props {
  ticker: string;
  /** What the reports are called: "10-K", "20-F", or "annual report" for a mix. */
  report: string;
  tiles: ReportTile[];
}

type Progress =
  | { state: "idle" }
  | { state: "downloading"; year: number; done: number[]; years: number[] }
  | { state: "comparing"; done: number; total: number; years: number[] }
  | { state: "stopped"; message: string };

const fy = (years: readonly number[]) => `FY${describeYears(years)}`;
const BASE = "flex min-h-18 w-full flex-col justify-center gap-0.5 rounded border px-3.5 py-2 text-left";

export function ReportTiles({ ticker, report, tiles }: Props) {
  const router = useRouter();
  const panel = useFilingPanel();
  const [refreshing, startRefresh] = useTransition();
  const [progress, setProgress] = useState<Progress>({ state: "idle" });

  const available = tiles.filter((t) => t.state === "available").map((t) => t.year);
  const downloaded = tiles.filter((t) => t.state === "in_use" || t.state === "saved").map((t) => t.year);
  // With nothing in use yet, the two newest are offered from the start.
  const [choice, setChoice] = useState<number | null>(() => (downloaded.length === 0 ? (defaultYears(available)[0] ?? null) : null));
  const picked = choice !== null && available.includes(choice) ? choice : null;
  const addition = picked === null ? null : additionFor(picked, tiles);
  const busy = progress.state === "downloading" || progress.state === "comparing" || refreshing;

  /** The new data and the cleared choice appear together, so the page never shows half of each. */
  function finish(next: Progress) {
    startRefresh(() => {
      router.refresh();
      setChoice(null);
      setProgress(next);
    });
  }

  async function add(years: number[], pairs: number) {
    const order = [...years].sort((a, b) => b - a);
    for (const [i, year] of order.entries()) {
      setProgress({ state: "downloading", year, done: order.slice(0, i), years: order });
      let outcome: TextLoadOutcome;
      try {
        const response = await fetch(`/api/companies/${encodeURIComponent(ticker)}/text-load`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ year, years }),
        });
        outcome = (await response.json()) as TextLoadOutcome;
      } catch {
        outcome = { status: "failed", message: "Couldn't reach the server. Check your connection and try again." };
      }
      if (outcome.status !== "done") {
        // Reports finished so far are kept. One that can't be read is marked on its tile after the refresh.
        const unreadable = outcome.status === "unreadable";
        const stopped: Progress = { state: "stopped", message: unreadable ? `Stopped at FY${year}: its text can't be read.` : outcome.message };
        if (i > 0 || unreadable) finish(stopped);
        else setProgress(stopped);
        return;
      }
    }
    // A failed comparison keeps the downloads; the risk changes section then offers a Compare button.
    if (pairs > 0) {
      const result = await runComparisons(ticker, (done) => setProgress({ state: "comparing", done, total: pairs, years }));
      if (!result.ok) console.warn("comparison stopped:", result.message);
    }
    finish({ state: "idle" });
  }

  function tileBody(t: ReportTile) {
    const loading = (progress.state === "downloading" || progress.state === "comparing") && progress.years.includes(t.year);
    const planned = !loading && addition?.problem === null && addition.years.includes(t.year);
    if (t.state === "in_use" || (t.state === "saved" && t.canOpen)) {
      const used = t.state === "in_use";
      return (
        <button
          type="button"
          onClick={() => panel.openFiling(t.filingId, ticker)}
          title={`Open the FY${t.year} ${t.form}`}
          className={`${BASE} ${used ? "border-black bg-black text-white hover:bg-gray-800" : "border-gray-400 hover:border-black"}`}
        >
          <span className="flex items-center justify-between font-semibold">
            FY{t.year} <SmallBookIcon />
          </span>
          <span className={`text-sm ${used ? "text-gray-200" : "text-gray-600"}`}>{used ? "✓ In use" : "Saved, not used"}</span>
        </button>
      );
    }
    if (t.state === "unreadable") {
      return (
        <div className={`${BASE} border-gray-200 bg-gray-50 text-gray-500`}>
          <span className="font-semibold">FY{t.year}</span>
          <span className="text-sm">Can&apos;t be read</span>
        </div>
      );
    }
    const label = !loading
      ? planned
        ? "✓ To be added"
        : "+ Add"
      : progress.state !== "downloading" || progress.done.includes(t.year)
        ? "✓ Downloaded"
        : progress.year === t.year
          ? "Downloading…"
          : "Waiting";
    return (
      <button
        type="button"
        disabled={busy}
        aria-pressed={planned}
        onClick={() => {
          setProgress({ state: "idle" });
          setChoice(picked === t.year ? null : t.year);
        }}
        className={`${BASE} ${planned || loading ? "border-black bg-gray-100" : "border-dashed border-gray-400 enabled:hover:border-solid enabled:hover:border-black"}`}
      >
        <span className="font-semibold">FY{t.year}</span>
        <span className="text-sm text-gray-600">{label}</span>
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {tiles.map((t) => (
          <li key={t.year}>{tileBody(t)}</li>
        ))}
      </ul>

      {busy ? (
        <p role="status" className="flex items-center gap-2">
          <span className="inline-block size-3 animate-spin rounded-full border-2 border-gray-300 border-t-gray-700" aria-hidden />
          {progress.state === "downloading"
            ? `Downloading the FY${progress.year} ${report} and preparing it for search (${progress.done.length + 1} of ${progress.years.length})…`
            : progress.state === "comparing"
              ? `Comparing the risk factors year by year (${progress.done} of ${progress.total} done)…`
              : "Updating the page…"}
        </p>
      ) : addition && picked !== null ? (
        <AddBox report={report} picked={picked} addition={addition} downloaded={downloaded} onAdd={add} onCancel={() => setChoice(null)} />
      ) : available.length > 0 ? (
        <p className="text-sm text-gray-600">Pick a year marked + Add to see what it gives you, how long it takes and what it costs.</p>
      ) : null}
      {progress.state === "stopped" && !busy && (
        <p role="alert" className="text-red-700">
          {progress.message}
        </p>
      )}
    </div>
  );
}

interface AddBoxProps {
  report: string;
  picked: number;
  addition: ReturnType<typeof additionFor>;
  downloaded: number[];
  onAdd: (years: number[], pairs: number) => Promise<void>;
  onCancel: () => void;
}

/** What adding the picked year gives and takes, before it starts. */
function AddBox({ report, picked, addition, downloaded, onAdd, onCancel }: AddBoxProps) {
  if (addition.problem) return <p className="rounded border border-gray-300 p-4">{addition.problem}</p>;
  const { years, alsoNeeded } = addition;
  const estimate = estimateTextLoad(years, downloaded);
  const pairs = estimate.newPairs;
  return (
    <section aria-label={`Add ${fy(years)}`} className="flex flex-col gap-3 rounded border border-gray-300 p-5">
      <h3 className="text-lg font-semibold">
        Add the {fy(years)} {report}
        {years.length > 1 ? "s" : ""}
      </h3>
      {alsoNeeded.length > 0 && (
        <p className="text-gray-600">
          {fy(alsoNeeded)} {alsoNeeded.length === 1 ? "is" : "are"} included with FY{picked}, because Filer compares back-to-back years.
        </p>
      )}
      <dl className="grid grid-cols-1 gap-x-5 gap-y-2 sm:grid-cols-[auto_1fr]">
        <dt className="font-medium">Ask the filings</dt>
        <dd className="text-gray-700">will {downloaded.length > 0 && "also "}search {fy(years)}.</dd>
        <dt className="font-medium">Risk changes</dt>
        <dd className="text-gray-700">
          {pairs.length > 0
            ? `will compare the risk factors of ${pairs.map(([a, b]) => `FY${a} → FY${b}`).join(", ")}.`
            : "needs a second year to compare with."}
        </dd>
        <dt className="font-medium">Takes</dt>
        <dd className="text-gray-700">{formatWait(estimate.waitSeconds)}</dd>
        <dt className="font-medium">Claude cost</dt>
        <dd className="text-gray-700">
          {pairs.length === 0
            ? "$0: nothing to compare yet"
            : `about ${formatUsd(estimate.claudeCost.typical)} (${formatUsd(estimate.claudeCost.low)}–${formatUsd(estimate.claudeCost.high)}, depending on how much changed)`}
        </dd>
      </dl>
      {estimate.problem && <p className="text-red-700">{estimate.problem}</p>}
      <div className="flex items-center gap-4">
        <button
          type="button"
          disabled={estimate.problem !== null}
          onClick={() => void onAdd(years, pairs.length)}
          className="min-h-11 rounded-full bg-black px-5 font-medium text-white disabled:bg-gray-500"
        >
          Add {fy(years)}
        </button>
        <button type="button" onClick={onCancel} className="min-h-11 underline underline-offset-4">
          Cancel
        </button>
      </div>
    </section>
  );
}
