/**
 * What each stored item is called in the filing it came from. Sections are
 * stored under 10-K item numbers whatever the form (decisions 2026-12-21), so
 * search, Ask and What changed treat a 20-F's risk factors like a 10-K's; only
 * the label differs. Pure.
 */
const FORM_20F_NAMES: Record<string, string> = { "1": "4", "1A": "3.D", "7": "5", "7A": "11", "8": "18" };

/** The item number a reader finds in the document: stored "1A" is "3.D" in a 20-F. */
export function itemNumber(item: string, form: string): string {
  return form.startsWith("20-F") ? (FORM_20F_NAMES[item] ?? item) : item;
}
