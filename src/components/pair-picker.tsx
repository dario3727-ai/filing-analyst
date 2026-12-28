"use client";

/**
 * The year picker at the top of "Changes made to Item 1A" (decisions
 * 2026-12-27): one button per pair of back-to-back years in use. Choosing one
 * loads that comparison only, and records it in the address (?changes=2024),
 * so a link opens the same one. An answer in Ask the filings stays.
 */
import { LoadingLine } from "./loading-book";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { urlWithPair, type YearPair } from "@/lib/web/risk-pairs";

export function PairPicker({ pairs, chosen }: { pairs: YearPair[]; chosen: YearPair }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div role="group" aria-label="Fiscal years to compare" className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-gray-600">Compare</span>
      {pairs.map((p) => {
        const on = p.to === chosen.to;
        return (
          <button
            key={p.to}
            type="button"
            aria-pressed={on}
            disabled={pending}
            onClick={() => {
              if (!on) startTransition(() => router.push(urlWithPair(window.location.href, p.to, pairs[0]!.to), { scroll: false }));
            }}
            className={`min-h-11 rounded-full border px-4.5 tabular-nums ${on ? "border-black bg-black text-white" : "border-gray-300 enabled:hover:border-gray-500"}`}
          >
            FY{p.from} → FY{p.to}
          </button>
        );
      })}
      <span role="status" className="text-sm text-gray-500">
        {pending && <LoadingLine>Loading…</LoadingLine>}
      </span>
    </div>
  );
}
