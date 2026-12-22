/**
 * Which annual report forms Filer reads the text of, and what to call them
 * (decisions 2026-12-21). A 40-F keeps its text in separate attached
 * documents, so only its numbers are read for now. Pure.
 */
export const TEXT_FORMS: readonly string[] = ["10-K", "20-F"];

export const readsText = (form: string): boolean => TEXT_FORMS.includes(form);

/** "10-K" when every report is one, "20-F" likewise; "annual report" for a mix (a company that changed form) or none. */
export function reportName(forms: readonly string[]): string {
  const distinct = [...new Set(forms)];
  return distinct.length === 1 ? distinct[0]! : "annual report";
}
