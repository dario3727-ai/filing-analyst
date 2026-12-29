"use client";

/**
 * New, Removed and Reworded risks as three groups, each with its own color
 * and heading, like "2 New" (decisions 2026-12-27 and 2026-12-29). The three
 * counts on top also work as filters: click one to see only that group, click
 * it again for all. Green and red are the colors the wording changes already
 * use for added and removed words. The word is always there too, so nothing
 * depends on seeing the color.
 */
import { useState, type ReactNode } from "react";
import type { RiskItem } from "@/lib/web/risk-view";

export type ChangeKind = RiskItem["kind"];

export const KIND_STYLE: Record<ChangeKind, { label: string; text: string; tint: string; outline: string }> = {
  added: { label: "New", text: "text-green-800", tint: "bg-green-50", outline: "border-green-600" },
  removed: { label: "Removed", text: "text-red-800", tint: "bg-red-50", outline: "border-red-600" },
  modified: { label: "Reworded", text: "text-blue-800", tint: "bg-blue-50", outline: "border-blue-600" },
};

export interface ChangeGroup {
  kind: ChangeKind;
  count: number;
  list: ReactNode;
}

/** `note`: a small line between the counts and the first group. */
export function ChangeGroups({ groups, note }: { groups: ChangeGroup[]; note?: ReactNode }) {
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
              className={`rounded border-2 px-2.5 py-2.5 text-left text-sm font-semibold whitespace-nowrap tabular-nums sm:px-4 sm:text-lg ${
                g.count === 0 ? "border-transparent bg-gray-50 text-gray-500" : `${s.tint} ${s.text} ${on ? s.outline : "border-transparent hover:border-gray-300"}`
              }`}
            >
              {g.count} {s.label}
            </button>
          );
        })}
      </div>
      {note && <div className="-my-4">{note}</div>}
      {groups
        .filter((g) => g.count > 0)
        .map((g) => {
          const s = KIND_STYLE[g.kind];
          return (
            // Hidden, not removed: opened wording changes stay open while filtering.
            <section key={g.kind} hidden={only !== null && only !== g.kind} aria-label={`${s.label} risks`}>
              <h3 className={`mb-4 text-lg font-semibold tabular-nums ${s.text}`}>
                {g.count} {s.label}
              </h3>
              {g.list}
            </section>
          );
        })}
    </div>
  );
}
