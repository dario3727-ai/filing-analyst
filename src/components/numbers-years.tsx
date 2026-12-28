"use client";

/**
 * How many fiscal years the Numbers tab shows (decisions 2026-12-01). The
 * server renders every available year (up to 10) once; this wrapper keeps
 * a count and the year cells below read it, so the − / + buttons is
 * instant, with no reload, and nothing else on the page (like an answer in
 * Ask the filings) is touched. The count is recorded in the URL (?years=5,
 * left out at the default 3) so a link opens with the same columns.
 */
import { createContext, useContext, useState, type ReactNode } from "react";
import { DEFAULT_NUMBER_YEARS, fiscalYearsLabel, isShown, urlWithCount } from "@/lib/web/years";

const CountContext = createContext<number>(DEFAULT_NUMBER_YEARS);

interface Props {
  /** Every year the tables were rendered for, oldest first. */
  years: number[];
  initialCount: number;
  children: ReactNode;
}

export function NumbersYears({ years, initialCount, children }: Props) {
  const [count, setCount] = useState(initialCount);
  const shown = years.slice(years.length - count);

  function change(next: number) {
    const clamped = Math.min(years.length, Math.max(1, next));
    setCount(clamped);
    window.history.replaceState(window.history.state, "", urlWithCount(window.location.href, "years", clamped, DEFAULT_NUMBER_YEARS));
  }

  const button = "h-11 w-11 rounded border border-gray-300 text-lg leading-none hover:border-gray-500 disabled:cursor-default disabled:border-gray-200 disabled:text-gray-400";
  return (
    <CountContext.Provider value={count}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={button} onClick={() => change(count - 1)} disabled={count <= 1} aria-label="Show one year fewer">
          −
        </button>
        <button type="button" className={button} onClick={() => change(count + 1)} disabled={count >= years.length} aria-label="Show one more year">
          +
        </button>
        <span className="ml-2 text-gray-600" aria-live="polite">
          {fiscalYearsLabel(shown)} <span className="text-sm text-gray-500">({count} of {years.length} years)</span>
        </span>
      </div>
      {children}
    </CountContext.Provider>
  );
}

/**
 * A table cell for one year, `age` years before the newest (0 = newest);
 * rendered only while that year is shown.
 */
export function YearCell({ age, header, className, title, children }: { age: number; header?: boolean; className?: string; title?: string; children: ReactNode }) {
  const count = useContext(CountContext);
  if (!isShown(age, count)) return null;
  return header ? (
    <th scope="col" className={className} title={title}>
      {children}
    </th>
  ) : (
    <td className={className} title={title}>
      {children}
    </td>
  );
}

/** Anything tied to one year (a red flag), shown only while that year is. */
export function ShownForAge({ age, children }: { age: number; children: ReactNode }) {
  return isShown(age, useContext(CountContext)) ? <>{children}</> : null;
}

/** Shown only when none of these years is visible (e.g. "no red flags in the years shown"). */
export function NoneShown({ ages, children }: { ages: number[]; children: ReactNode }) {
  const count = useContext(CountContext);
  return ages.some((a) => isShown(a, count)) ? null : <>{children}</>;
}
