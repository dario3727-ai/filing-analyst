"use client";

/**
 * The Text tab of a company with no downloaded 10-K (phase 2, step 2;
 * decisions 2026-12-20): the visitor picks which years' 10-Ks to download,
 * with the two most recent ticked, and sees what it will cost in Claude
 * money and how long it will take before starting. Downloading itself is
 * connected in step 3.
 */
import { useMemo, useState } from "react";
import { defaultYears, estimateTextLoad, formatUsd, formatWait, MAX_YEARS_PER_LOAD } from "@/lib/text-load/estimate";

interface Props {
  companyName: string;
  /** Fiscal years with a 10-K listed for the company, any order. */
  available: number[];
}

export function DownloadTenKs({ companyName, available }: Props) {
  const years = useMemo(() => [...new Set(available)].sort((a, b) => b - a), [available]);
  const recommended = useMemo(() => new Set(defaultYears(years)), [years]);
  const [picked, setPicked] = useState<Set<number>>(() => new Set(recommended));
  const estimate = estimateTextLoad([...picked]);

  if (years.length === 0) {
    return <p>The SEC lists no 10-K for {companyName} in the last 10 years, so there is no filing text to search.</p>;
  }

  function toggle(year: number) {
    setPicked((current) => {
      const next = new Set(current);
      if (!next.delete(year)) next.add(year);
      return next;
    });
  }

  const full = picked.size >= MAX_YEARS_PER_LOAD;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="download-10ks-title">
      <div>
        <h2 id="download-10ks-title" className="text-lg font-semibold">
          Download 10-Ks to ask questions and see what changed
        </h2>
        <p className="text-sm text-gray-700">
          No 10-K has been downloaded for {companyName} yet. Pick the years to download (up to {MAX_YEARS_PER_LOAD}).
          Back-to-back years let Filer compare what changed in the risk factors.
        </p>
      </div>

      <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <legend className="sr-only">Fiscal years to download</legend>
        {years.map((year) => {
          const checked = picked.has(year);
          return (
            <label key={year} className={`flex items-center gap-1.5 ${!checked && full ? "text-gray-400" : ""}`}>
              <input type="checkbox" checked={checked} disabled={!checked && full} onChange={() => toggle(year)} />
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
            <>$0: one year has nothing to compare</>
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
        Downloading and preparing the 10-Ks for search cost nothing from Claude. Questions in Ask the filings are billed
        separately when asked.
      </p>

      {estimate.problem && <p className="text-sm text-red-700">{estimate.problem}</p>}
      <div className="flex items-center gap-3">
        <button
          type="button"
          // Connected in step 3 (server downloads with guardrails).
          disabled
          className="rounded bg-gray-900 px-3 py-1.5 text-sm text-white disabled:opacity-40"
        >
          Download {estimate.toDownload.length} {estimate.toDownload.length === 1 ? "10-K" : "10-Ks"}
        </button>
        <span className="text-xs text-gray-500">Downloads aren&apos;t switched on yet.</span>
      </div>
    </section>
  );
}
