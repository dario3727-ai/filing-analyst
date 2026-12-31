"use client";

/**
 * How many fiscal years the Numbers tab shows (decisions 2026-12-01). The
 * server renders every available year (up to 10) once; this wrapper keeps
 * a count and the year cells below read it, so adding or
 * removing a year is instant, with no reload, and nothing else on the page (like an answer in
 * Ask the filings) is touched. The count is recorded in the URL (?years=5,
 * left out at the default 3) so a link opens with the same columns.
 */
import { createContext, useContext, useState, type ReactNode } from "react";
import { unfoldedAfter } from "@/lib/web/flag-fold";
import { DEFAULT_NUMBER_YEARS, isShown, urlWithCount } from "@/lib/web/years";
import { Switch } from "./switch";

interface Shown {
  count: number;
  /** How many years there are to show. */
  total: number;
  change: (next: number) => void;
  /** The red flags box is unfolded for this many of the newest years (flag-fold.ts). */
  unfolded: number;
  setUnfolded: (years: number) => void;
  /** Whether Key financials shows the percent change between years; on until the reader switches it off. */
  changes: boolean;
  setChanges: (on: boolean) => void;
}

const ShownContext = createContext<Shown>({
  count: DEFAULT_NUMBER_YEARS,
  total: DEFAULT_NUMBER_YEARS,
  change: () => {},
  unfolded: DEFAULT_NUMBER_YEARS,
  setUnfolded: () => {},
  changes: true,
  setChanges: () => {},
});

export const useShownYears = () => useContext(ShownContext);

interface Props {
  /** How many years the tables were rendered for. */
  total: number;
  initialCount: number;
  children: ReactNode;
}

export function NumbersYears({ total, initialCount, children }: Props) {
  const [count, setCount] = useState(initialCount);
  const [unfolded, setUnfolded] = useState(DEFAULT_NUMBER_YEARS);
  const [changes, setChanges] = useState(true);

  function change(next: number) {
    const clamped = Math.min(total, Math.max(1, next));
    setCount(clamped);
    setUnfolded((u) => unfoldedAfter(u, clamped));
    window.history.replaceState(window.history.state, "", urlWithCount(window.location.href, "years", clamped, DEFAULT_NUMBER_YEARS));
  }

  return <ShownContext.Provider value={{ count, total, change, unfolded, setUnfolded, changes, setChanges }}>{children}</ShownContext.Provider>;
}

/** The + and − above the first table: one more, or one fewer, year in both tables. */
export function YearButtons() {
  const { count, total, change } = useContext(ShownContext);
  if (total < 2) return null;
  // Buttons big enough for a thumb around smaller circles.
  const button = "flex h-11 w-7.5 items-center justify-center text-black hover:text-gray-600 disabled:cursor-default disabled:text-gray-300";
  return (
    // Rises into the space above the title, so the table below doesn't move.
    <div className="-mt-5 -mb-2 flex flex-col items-end">
      <span className="-mb-2 text-sm whitespace-nowrap text-gray-500" aria-live="polite">
        {count} of {total} years
      </span>
      <div className="mr-2.75 flex">
        <button type="button" className={button} onClick={() => change(count + 1)} disabled={count >= total} aria-label="Show one more year">
          <RoundIcon path="M7 12h10M12 7v10" />
        </button>
        <button type="button" className={button} onClick={() => change(count - 1)} disabled={count <= 1} aria-label="Show one year fewer">
          <RoundIcon path="M7 12h10" />
        </button>
      </div>
    </div>
  );
}

/**
 * Beside the year buttons and laid out like them, label above control. On a
 * phone, where the two don't fit next to the title, on its own line under it.
 */
export function PercentChangeSwitch() {
  const { total, changes, setChanges } = useContext(ShownContext);
  if (total < 2) return null;
  return (
    <Switch on={changes} onChange={setChanges} className="order-last basis-full text-sm sm:order-none sm:-mt-5 sm:-mb-2 sm:ml-auto sm:h-14 sm:basis-auto sm:flex-col-reverse sm:justify-end sm:gap-1 sm:py-0">
      <span className="whitespace-nowrap text-gray-500">Show percent change</span>
    </Switch>
  );
}

function RoundIcon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <circle cx="12" cy="12" r="10.5" />
      <path d={path} />
    </svg>
  );
}

interface CellProps {
  age: number;
  header?: boolean;
  className?: string;
  title?: string;
  children: ReactNode;
}

/**
 * A table cell for one year, `age` years before the newest (0 = newest);
 * rendered only while that year is shown.
 */
export function YearCell({ age, header, className, title, children }: CellProps) {
  const { count } = useContext(ShownContext);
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

/** A cell between two years, `age` being the older one's: only while the percent changes are switched on. */
export function ChangeCell(props: CellProps) {
  return useContext(ShownContext).changes ? <YearCell {...props} /> : null;
}

/** A year cell laid out as a pair with the change beside it while the changes are on (`paired`), and as usual otherwise. */
export function PairedYearCell({ paired, alone, className, ...cell }: CellProps & { paired: string; alone: string }) {
  const { changes } = useContext(ShownContext);
  return <YearCell {...cell} className={`${className ?? ""} ${changes ? paired : alone}`} />;
}

/** Its content only while the changes are on and the year before this one is shown too (a change needs both). */
export function ChangeShown({ age, children }: { age: number; children: ReactNode }) {
  const { count, changes } = useContext(ShownContext);
  return changes && isShown(age + 1, count) ? children : null;
}
