"use client";

/**
 * Which fiscal years the Text tab covers (decisions 2026-12-01): the
 * latest 2 downloaded 10-Ks by default, and a button to add the next prior
 * year when that 10-K is downloaded. Changing the years reloads the page's
 * data (?textYears=3) because Ask the filings and What changed are read
 * for those years on the server; the Numbers tab's own count is kept.
 */
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { DEFAULT_TEXT_YEARS, fiscalYearsLabel, urlWithCount } from "@/lib/web/years";

interface Props {
  /** The years covered now, oldest first. */
  years: number[];
  /** The next prior downloaded year, or null when there's none to add. */
  addable: number | null;
}

export function TextYears({ years, addable }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function setCount(count: number) {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", "text");
    startTransition(() => router.push(urlWithCount(url.href, "textYears", count, DEFAULT_TEXT_YEARS), { scroll: false }));
  }

  const oldest = years[0];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span>
        Filings covered: {fiscalYearsLabel(years)}
      </span>
      {addable !== null && (
        <button type="button" className="underline disabled:opacity-50" disabled={pending} onClick={() => setCount(years.length + 1)}>
          + Add FY{addable}
        </button>
      )}
      {years.length > DEFAULT_TEXT_YEARS && oldest !== undefined && (
        <button type="button" className="underline disabled:opacity-50" disabled={pending} onClick={() => setCount(years.length - 1)}>
          − Remove FY{oldest}
        </button>
      )}
      {pending && <span className="text-gray-500">Loading…</span>}
      {addable === null && years.length <= DEFAULT_TEXT_YEARS && (
        <span className="text-xs text-gray-500">Earlier years can be added once their 10-Ks are downloaded.</span>
      )}
    </div>
  );
}
