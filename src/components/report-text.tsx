import type { ReactNode } from "react";

/**
 * The gray box around a report's own words in the risk changes, so they stand
 * apart from the page's text around them: the wording changes, the whole
 * section and the full text of a new or removed risk (decisions 2026-12-30).
 */
export function ReportText({ children }: { children: ReactNode }) {
  return <div className="mt-2 rounded-lg bg-gray-100 p-4 leading-relaxed sm:px-5">{children}</div>;
}
