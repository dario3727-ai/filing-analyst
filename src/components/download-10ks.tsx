"use client";

/**
 * The Text tab of a company with no downloaded annual report (phase 2, step 2;
 * decisions 2026-12-20): the visitor picks which years' reports (10-K or 20-F) to download,
 * with the two most recent ticked, and sees what it will cost in Claude
 * money and how long it will take before starting. Download asks the server
 * for one year at a time, newest first, so whatever finishes is an unbroken
 * run of years the Text tab can use; then the page reloads its data.
 */
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { TextLoadOutcome } from "@/lib/text-load/web-text-load";
import { runComparisons } from "./compare-risks";
import { defaultYears, estimateTextLoad, formatUsd, formatWait, MAX_YEARS_PER_LOAD } from "@/lib/text-load/estimate";

interface Props {
  ticker: string;
  companyName: string;
  /** What the reports are called: "10-K", "20-F", or "annual report" for a mix. */
  report: string;
  /** Fiscal years with a report listed for the company, any order. */
  available: number[];
  /**
   * Years already downloaded and ready (embedded). With some, this is the
   * Text tab's "Download more": it offers the rest, including a year
   * whose download stopped halfway (decisions 2026-12-20, step 6).
   */
  downloaded?: number[];
}

type Progress =
  | { state: "idle" }
  | { state: "running"; year: number; done: number; total: number }
  | { state: "comparing"; done: number; total: number }
  | { state: "stopped"; message: string };

export function DownloadTenKs({ ticker, companyName, report, available, downloaded = [] }: Props) {
  const router = useRouter();
  const [progress, setProgress] = useState<Progress>({ state: "idle" });
  const years = useMemo(() => [...new Set(available)].filter((y) => !downloaded.includes(y)).sort((a, b) => b - a), [available, downloaded]);
  const recommended = useMemo(() => new Set(defaultYears(years, downloaded)), [years, downloaded]);
  const [chosen, setPicked] = useState<Set<number>>(() => new Set(recommended));
  // A year can leave the list after a try (its text can't be searched), so drop it from the choice too.
  const picked = new Set([...chosen].filter((y) => years.includes(y)));
  const estimate = estimateTextLoad([...picked], downloaded);
  const more = downloaded.length > 0;

  if (more && years.length === 0) return null;
  if (years.length === 0) {
    return <p>The SEC lists no {report} for {companyName} in the last 10 years, so there is no filing text to search.</p>;
  }

  function toggle(year: number) {
    setPicked((current) => {
      const next = new Set(current);
      if (!next.delete(year)) next.add(year);
      return next;
    });
  }

  async function download() {
    const years = [...estimate.toDownload].sort((a, b) => b - a);
    for (const [i, year] of years.entries()) {
      setProgress({ state: "running", year, done: i, total: years.length });
      let outcome: TextLoadOutcome;
      try {
        const response = await fetch(`/api/companies/${encodeURIComponent(ticker)}/text-load`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ year, years: [...picked] }),
        });
        outcome = (await response.json()) as TextLoadOutcome;
      } catch {
        outcome = { status: "failed", message: "Couldn't reach the server. Check your connection and try again." };
      }
      if (outcome.status !== "done") {
        // Years finished so far are kept; show them and why it stopped. A year that can't be searched
        // is explained on the page after the refresh.
        const unreadable = outcome.status === "unreadable";
        setProgress({
          state: "stopped",
          message: unreadable ? `Stopped at FY${year}: its text can't be searched. Other years may be laid out the same way.` : outcome.message,
        });
        if (i > 0 || unreadable) router.refresh();
        return;
      }
    }
    // Then What changed, one pair at a time. A failure here keeps the downloads;
    // the Text tab then offers a Compare button for the missing pairs.
    const total = estimate.newPairs.length;
    if (total > 0) {
      const result = await runComparisons(ticker, (done) => setProgress({ state: "comparing", done, total }));
      if (!result.ok) console.warn("comparison stopped:", result.message);
    }
    router.refresh();
  }

  const running = progress.state === "running" || progress.state === "comparing";
  const full = picked.size >= MAX_YEARS_PER_LOAD;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="download-10ks-title">
      {!more && (
        <div>
          <h2 id="download-10ks-title" className="text-lg font-semibold">
            Download {report}s to ask questions and see what changed
          </h2>
          <p className="text-sm text-gray-700">
            No {report} has been downloaded for {companyName} yet. Pick the years to download (up to {MAX_YEARS_PER_LOAD}).
            Back-to-back years let Filer compare what changed in the risk factors.
          </p>
        </div>
      )}
      {more && (
        <p id="download-10ks-title" className="text-sm text-gray-700">
          Pick more years to download (up to {MAX_YEARS_PER_LOAD} at a time). They must join the downloaded years without a gap.
        </p>
      )}

      <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <legend className="sr-only">Fiscal years to download</legend>
        {years.map((year) => {
          const checked = picked.has(year);
          return (
            <label key={year} className={`flex items-center gap-1.5 ${!checked && full ? "text-gray-400" : ""}`}>
              <input type="checkbox" checked={checked} disabled={running || (!checked && full)} onChange={() => toggle(year)} />
              FY{year}
              {recommended.has(year) && <span className="text-xs text-gray-500">(recommended)</span>}
            </label>
          );
        })}
      </fieldset>

      <dl className="grid max-w-xl grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-gray-500">Claude cost</dt>
        <dd>
          {estimate.newPairs.length === 0 ? (
            <>{more ? "$0: no new back-to-back pair" : "$0: one year has nothing to compare"}</>
          ) : (
            <>
              about {formatUsd(estimate.claudeCost.typical)} for {estimate.newPairs.length}{" "}
              {estimate.newPairs.length === 1 ? "comparison" : "comparisons"}{" "}
              <span className="text-gray-500">
                ({formatUsd(estimate.claudeCost.low)}–{formatUsd(estimate.claudeCost.high)}, depending on how much the risk factors
                changed)
              </span>
            </>
          )}
        </dd>
        <dt className="text-gray-500">Wait</dt>
        <dd>{estimate.toDownload.length > 0 ? formatWait(estimate.waitSeconds) : "—"}</dd>
      </dl>
      <p className="text-xs text-gray-500">
        Downloading and preparing the {report}s for search cost nothing from Claude. Questions in Ask the filings are billed
        separately when asked.
      </p>

      {estimate.problem && <p className="text-sm text-red-700">{estimate.problem}</p>}
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={running || estimate.problem !== null}
          onClick={() => void download()}
          className="min-h-11 rounded-full bg-black px-5 font-medium text-white disabled:bg-gray-500"
        >
          Download {estimate.toDownload.length} {estimate.toDownload.length === 1 ? "year" : "years"}
        </button>
        {running && (
          <span className="flex items-center gap-2 text-sm" role="status">
            <span className="inline-block size-3 animate-spin rounded-full border-2 border-gray-300 border-t-gray-700" aria-hidden />
            {progress.state === "running"
              ? `Downloading FY${progress.year} (${progress.done + 1} of ${progress.total})…`
              : `Comparing the risk factors with Claude (${progress.done} of ${progress.total} done)…`}
          </span>
        )}
      </div>
      {progress.state === "stopped" && <p className="text-sm text-red-700">{progress.message}</p>}
    </section>
  );
}
