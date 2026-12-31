"use client";

/**
 * The strip at the top of other pages while a company loads (decisions
 * 2026-12-27): names the company, shows how far it is and the time left, offers
 * to cancel, and to open it once it is ready. The company's own page shows its load itself. Loads are
 * kept in lib/prepare/jobs.ts, outside the pages, so they go on while the
 * visitor looks at another company.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { cancelLoad, currentLoads, markSeen, noLoads, subscribeToLoads, type Load } from "@/lib/prepare/jobs";
import { shortName } from "@/lib/web/company-name";
import { companyInPath } from "@/lib/web/filing-choices";
import { LoadingBook, ProgressBar } from "./loading-book";
import { useProgress } from "./use-progress";

export function LoadBar() {
  const viewed = companyInPath(usePathname());
  const loads = useSyncExternalStore(subscribeToLoads, currentLoads, noLoads);
  const elsewhere = loads.filter((l) => l.ticker !== viewed && !l.seen);
  if (elsewhere.length === 0) return null;
  return (
    <div className="sticky top-0 z-30 border-b border-gray-200 bg-white">
      {elsewhere.map((l) => (
        <Elsewhere key={l.ticker} load={l} />
      ))}
    </div>
  );
}

/** A company loading, or just finished, while the visitor is on another page. */
function Elsewhere({ load }: { load: Load }) {
  const { percent, left } = useProgress(load.steps, load.state === "running");
  const href = `/company/${load.ticker}`;
  return (
    <div className="@container">
      {load.state === "running" && <ProgressBar name={load.name} percent={percent} className="h-1" />}
      {/* Room on the right for the round book button. */}
      <div className="page-column flex min-h-11 items-center gap-x-4 pr-18 text-[15px]">
        {/* Only the name gives way on a phone, never what happened to it. */}
        <p role="status" className="flex min-w-0 items-center gap-1 whitespace-nowrap">
          {load.state === "running" && (
            <span className="mr-1.5">
              <LoadingBook />
            </span>
          )}
          {load.state === "running" && <span>Loading</span>}
          <span className="truncate">{shortName(load.name, load.ticker)}</span>
          {load.state !== "running" && <span>{load.state === "ready" ? "is ready" : "didn't load"}</span>}
        </p>
        {/* No room for it on a phone; the bar shows how far it is. */}
        {load.state === "running" && <span className="whitespace-nowrap text-gray-500 tabular-nums max-sm:hidden">{left}</span>}
        <Link href={href} className="flex min-h-11 items-center font-medium whitespace-nowrap underline underline-offset-4">
          {load.state === "running" ? "Go back" : load.state === "ready" ? "Open" : "Try again"}
        </Link>
        {load.state === "running" ? (
          <button type="button" onClick={() => cancelLoad(load.ticker)} aria-label={`Cancel loading ${load.name}`} className="min-h-11 whitespace-nowrap text-gray-600 underline-offset-4 hover:text-black hover:underline">
            Cancel
          </button>
        ) : (
          <button type="button" onClick={() => markSeen(load.ticker)} aria-label={`Dismiss: ${load.name}`} className="min-h-11 px-2 text-lg text-gray-500 hover:text-black">
            ×
          </button>
        )}
      </div>
    </div>
  );
}
