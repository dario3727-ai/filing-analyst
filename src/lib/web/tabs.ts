/**
 * The results page's two tabs: Numbers (financials, ratios, red flags,
 * filings, XBRL facts) and Text (Ask the filings, What changed). Pure.
 */
export type ReportTab = "numbers" | "text";

export const REPORT_TABS: readonly { id: ReportTab; label: string }[] = [
  { id: "numbers", label: "Numbers" },
  { id: "text", label: "Text" },
];

/** ?tab=text opens Text; anything else (missing, misspelled, an array) opens Numbers, the default. */
export function parseTab(value: unknown): ReportTab {
  return value === "text" ? "text" : "numbers";
}

/** The page URL with the tab recorded: Numbers is the default, so it's left out of the URL. */
export function urlWithTab(href: string, tab: ReportTab): string {
  const url = new URL(href);
  if (tab === "numbers") url.searchParams.delete("tab");
  else url.searchParams.set("tab", tab);
  return `${url.pathname}${url.search}${url.hash}`;
}
