"use client";

/**
 * New, Removed and Reworded risks as three groups, each with its own color,
 * sign and heading (decisions 2026-12-27). The three counts on top also work
 * as filters: click one to see only that group, click it again for all.
 * Green and red are the colors the wording changes already use for added and
 * removed words. The sign and the word are always there too, so nothing
 * depends on seeing the color.
 */
import { useState, type ReactNode } from "react";
import type { RiskItem } from "@/lib/web/risk-view";

export type ChangeKind = RiskItem["kind"];

export const KIND_STYLE: Record<ChangeKind, { label: string; sign: string; text: string; tint: string; outline: string }> = {
  added: { label: "New", sign: "+", text: "text-green-800", tint: "bg-green-50", outline: "border-green-600" },
  removed: { label: "Removed", sign: "−", text: "text-red-800", tint: "bg-red-50", outline: "border-red-600" },
  modified: { label: "Reworded", sign: "≈", text: "text-blue-800", tint: "bg-blue-50", outline: "border-blue-600" },
};

export interface ChangeGroup {
  kind: ChangeKind;
  count: number;
  /** What the group means, e.g. "In the FY2025 10-K but not the FY2024 10-K". */
  about: string;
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
              className={`flex flex-col items-start rounded border-2 px-2.5 py-2.5 text-left sm:px-4 ${
                g.count === 0 ? "border-transparent bg-gray-50 text-gray-500" : `${s.tint} ${s.text} ${on ? s.outline : "border-transparent hover:border-gray-300"}`
              }`}
            >
              <span className="text-2xl leading-tight font-semibold tabular-nums">{g.count}</span>
              <span className="text-sm font-medium whitespace-nowrap sm:text-base">
                <span aria-hidden>{s.sign}</span> {s.label}
              </span>
            </button>
          );
        })}
      </div>
      {groups
        .filter((g) => g.count > 0)
        .map((g) => {
          const s = KIND_STYLE[g.kind];
          return (
            // Hidden, not removed: opened wording changes stay open while filtering.
            <section key={g.kind} hidden={only !== null && only !== g.kind} aria-label={`${s.label} risks`}>
              <h3 className={`text-lg font-semibold ${s.text}`}>
                <span aria-hidden>{s.sign}</span> {s.label} <span className="font-normal tabular-nums">({g.count})</span>
              </h3>
              <p className="mb-4 text-sm text-gray-500">{g.about}</p>
              {g.list}
            </section>
          );
        })}
    </div>
  );
}
