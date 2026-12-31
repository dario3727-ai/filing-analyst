"use client";

/**
 * The red flags box between Key financials and Ratios: one block per rule, one line per year.
 * Adding years to the tables doesn't make it grow: flags from those years
 * wait behind a line at the bottom (lib/web/flag-fold.ts). The rules that
 * were checked are in a drop-down at the top right, flags or not, so "none"
 * means something.
 */
import { useEffect, useRef } from "react";
import { countFlags, foldedLabel } from "@/lib/web/flag-fold";
import type { RedFlagGroup } from "@/lib/web/report";
import { DEFAULT_NUMBER_YEARS, fiscalYearsLabel, yearsInRange } from "@/lib/web/years";
import { useShownYears } from "./numbers-years";

const LINE = "flex min-h-11 items-center gap-2 text-left text-[15px] font-medium hover:underline hover:underline-offset-4";

export function RedFlags({ groups, newestYear, rules }: { groups: RedFlagGroup[]; newestYear: number; rules: string[] }) {
  const { count, unfolded, setUnfolded } = useShownYears();
  const ages = groups.flatMap((g) => g.years.map((y) => newestYear - y.fiscalYear));
  const counts = countFlags(ages, count, unfolded);
  const years = Math.min(count, unfolded);
  const visible = groups
    .map((g) => ({ ...g, years: g.years.filter((y) => newestYear - y.fiscalYear < years) }))
    .filter((g) => g.years.length > 0);
  // The line at the bottom keeps its place while empty, so the page doesn't move when it appears.
  const hasEarlier = ages.some((a) => a >= DEFAULT_NUMBER_YEARS);
  // Something is unfolded that can be folded again.
  const extra = ages.some((a) => a >= DEFAULT_NUMBER_YEARS && a < years);
  return (
    <section aria-label="Red flags" className={`relative rounded border border-gray-300 px-5 pt-5 ${hasEarlier ? "pb-1" : "pb-5"}`}>
      <RulesChecked rules={rules} />
      {visible.length === 0 && (
        <h2 className="pr-36 font-medium">No red flags in {fiscalYearsLabel(yearsInRange({ from: newestYear - years + 1, to: newestYear }))}</h2>
      )}
      <div className="flex flex-col gap-4">
        {visible.map((g, i) => (
          <div key={g.rule} className="flex flex-col gap-1.5">
            {/* The first title leaves room for the drop-down. */}
            <h2 className={`text-lg font-semibold ${i === 0 ? "pr-36" : ""}`}>
              <span className="text-red-700">Red flag:</span> {g.label}
            </h2>
            <ul className="flex flex-col gap-1 tabular-nums">
              {g.years.map((y) => (
                <li key={y.fiscalYear}>
                  <span className="font-medium">FY{y.fiscalYear}</span> {y.detail}
                </li>
              ))}
            </ul>
            <p className="text-sm text-gray-500">Rule: {g.threshold}</p>
          </div>
        ))}
      </div>
      {hasEarlier && (
        <div className="flex min-h-11 flex-wrap gap-x-7">
          {counts.folded > 0 && (
            <button type="button" className={LINE} onClick={() => setUnfolded(count)}>
              <span aria-hidden>+</span> {foldedLabel(counts)}
            </button>
          )}
          {extra && (
            <button type="button" className={LINE} onClick={() => setUnfolded(DEFAULT_NUMBER_YEARS)}>
              <span aria-hidden>−</span> Show only the latest {DEFAULT_NUMBER_YEARS} years
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Opens over the page, so the box keeps its size. Closes on a click elsewhere or Escape. */
function RulesChecked({ rules }: { rules: string[] }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const box = ref.current;
      if (!box?.open) return;
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        if (box.contains(document.activeElement)) box.querySelector("summary")?.focus();
      } else if (e.target instanceof Node && box.contains(e.target)) return;
      box.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <details ref={ref} className="group absolute top-2.5 right-3 text-sm">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 px-2 whitespace-nowrap text-gray-600 hover:text-black [&::-webkit-details-marker]:hidden">
        {rules.length} rules checked
        <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="group-open:rotate-180">
          <path d="M2.5 4.5 6 8l3.5-3.5" />
        </svg>
      </summary>
      <ul className="absolute top-full right-0 z-20 flex w-72 max-w-[calc(100vw-4rem)] flex-col gap-2 rounded border border-gray-300 bg-white p-4 shadow-md">
        {rules.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </details>
  );
}
