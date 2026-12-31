"use client";

/**
 * New, Removed and Reworded risks, in that order; each change says which it is
 * (decisions 2026-12-30). The three counts on top also work as filters: click one to see only that group, click
 * it again for all. Green and red are the colors the wording changes already
 * use for added and removed words. The word is always there too, so nothing
 * depends on seeing the color.
 */
import { useState, type ReactNode } from "react";
import { KIND_STYLE, type ChangeKind } from "./change-kind";

export interface ChangeGroup {
  kind: ChangeKind;
  count: number;
  /** How many of them are of high materiality; given for reworded risks only, the longest list. */
  high?: number;
  list: ReactNode;
}

export function ChangeGroups({ groups }: { groups: ChangeGroup[] }) {
  const [only, setOnly] = useState<ChangeKind | null>(null);
  return (
    <div className="flex flex-col gap-9">
      <div role="group" aria-label="Show one kind of change" className="grid grid-cols-3 gap-2">
        {groups.map((g) => {
          const s = KIND_STYLE[g.kind];
          const on = only === g.kind;
          return (
            <button
              key={g.kind}
              type="button"
              aria-pressed={on}
              disabled={g.count === 0}
              onClick={() => setOnly(on ? null : g.kind)}
              className={`flex flex-col items-start rounded border-2 px-2.5 py-2.5 text-left text-sm font-semibold whitespace-nowrap tabular-nums sm:px-4 sm:text-lg ${
                g.count === 0 ? "border-transparent bg-gray-50 text-gray-500" : `${s.tint} ${s.text} ${on ? s.outline : "border-transparent hover:border-gray-300"}`
              }`}
            >
              <span>
                {g.count} {s.label}
              </span>
              {/* Wraps on a phone, where the box is narrower than the line. */}
              {g.high ? <span className="text-[11px] leading-4 font-normal whitespace-normal sm:text-xs">{g.high} High materiality</span> : null}
            </button>
          );
        })}
      </div>
      <div>
        {groups
          .filter((g) => g.count > 0)
          .map((g, i) => (
            // Hidden, not removed: opened wording changes stay open while filtering.
            // The divider between two kinds matches those inside a list (risk-changes.tsx).
            <section
              key={g.kind}
              hidden={only !== null && only !== g.kind}
              aria-label={`${KIND_STYLE[g.kind].label} risks`}
              className={i > 0 && only === null ? "mt-7 border-t border-gray-400 pt-7" : ""}
            >
              {g.list}
            </section>
          ))}
      </div>
    </div>
  );
}
