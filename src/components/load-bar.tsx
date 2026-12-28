"use client";

/**
 * The progress bar at the top of every page while a company loads (decisions
 * 2026-12-27). On that company's own page it is only the bar; elsewhere it
 * also names the company, and offers to open it once it is ready. Loads are
 * kept in lib/prepare/jobs.ts, outside the pages, so they go on while the
 * visitor looks at another company.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { currentLoads, markSeen, noLoads, subscribeToLoads, type Load } from "@/lib/prepare/jobs";
import { shortName } from "@/lib/web/company-name";
import { companyInPath } from "@/lib/web/filing-choices";
import { usePercent } from "./use-percent";

export function LoadBar() {
  const viewed = companyInPath(usePathname());
  const loads = useSyncExternalStore(subscribeToLoads, currentLoads, noLoads);
  const here = loads.find((l) => l.ticker === viewed && l.state === "running");
  const elsewhere = loads.filter((l) => l.ticker !== viewed && !l.seen);
  return (
    <>
      {here && (
        <div className="fixed inset-x-0 top-0 z-50">
          <Bar load={here} />
        </div>
      )}
      {elsewhere.length > 0 && (
        <div className="sticky top-0 z-30 border-b border-gray-200 bg-white">
          {elsewhere.map((l) => (
            <Elsewhere key={l.ticker} load={l} />
          ))}
        </div>
      )}
    </>
  );
}

function Bar({ load }: { load: Load }) {
  const percent = usePercent(load.steps, load.state === "running");
  return (
    <div role="progressbar" aria-label={`Loading ${load.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-1 bg-gray-200">
      <div className="h-full bg-black transition-[width] duration-500 ease-out motion-reduce:transition-none" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** A company loading, or just finished, while the visitor is on another page. */
function Elsewhere({ load }: { load: Load }) {
  const percent = usePercent(load.steps, load.state === "running");
  const href = `/company/${load.ticker}`;
  return (
    <div>
      {load.state === "running" && <Bar load={load} />}
      {/* Room on the right for the round book button. */}
      <div className="mx-auto flex min-h-11 w-full max-w-5xl items-center gap-x-4 pr-18 pl-4 text-[15px]">
        {/* Only the name gives way on a phone, never what happened to it. */}
        <p role="status" className="flex min-w-0 gap-1 whitespace-nowrap">
          {load.state === "running" && <span>Loading</span>}
          <span className="truncate">{shortName(load.name, load.ticker)}</span>
          {load.state !== "running" && <span>{load.state === "ready" ? "is ready" : "didn't load"}</span>}
        </p>
        {load.state === "running" && <span className="text-gray-500 tabular-nums">{percent}%</span>}
        <Link href={href} className="flex min-h-11 items-center font-medium whitespace-nowrap underline underline-offset-4">
          {load.state === "running" ? "Go back" : load.state === "ready" ? "Open" : "Try again"}
        </Link>
        {load.state !== "running" && (
          <button type="button" onClick={() => markSeen(load.ticker)} aria-label={`Dismiss: ${load.name}`} className="min-h-11 px-2 text-lg text-gray-500 hover:text-black">
            ×
          </button>
        )}
      </div>
    </div>
  );
}
