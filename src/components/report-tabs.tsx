"use client";

/**
 * Numbers / Text tabs on the results page. Both panels are rendered once
 * and the buttons only show one, so switching is instant and keeps state
 * (an answer in Ask the filings survives a trip to Numbers). The tab is
 * recorded in the URL (?tab=text) without reloading, so a link can open
 * straight to Text.
 *
 * The tab row spans the full width with the tabs on the left; the right
 * side is kept free for the planned "Add Company to Compare" button.
 */
import { useState, type ReactNode } from "react";
import { REPORT_TABS, urlWithTab, type ReportTab } from "@/lib/web/tabs";

interface Props {
  initialTab: ReportTab;
  numbers: ReactNode;
  text: ReactNode;
}

export function ReportTabs({ initialTab, numbers, text }: Props) {
  const [tab, setTab] = useState<ReportTab>(initialTab);

  function choose(next: ReportTab) {
    setTab(next);
    // Record the tab without a navigation, so nothing reloads.
    window.history.replaceState(window.history.state, "", urlWithTab(window.location.href, next));
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center justify-between gap-2 border-b border-gray-300">
        <div role="tablist" aria-label="Show numbers or text" className="flex gap-1">
          {REPORT_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              onClick={() => choose(t.id)}
              className={`-mb-px border-b-2 min-h-11 px-4.5 ${tab === t.id ? "border-black font-semibold" : "border-transparent text-gray-600 hover:text-black"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {/* Right side reserved for "Add Company to Compare" (planned). */}
      </div>
      {REPORT_TABS.map((t) => (
        <div key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={tab !== t.id} className={`flex flex-col gap-11 ${t.id === "text" ? "text-column" : ""}`}>
          {t.id === "numbers" ? numbers : text}
        </div>
      ))}
    </div>
  );
}
