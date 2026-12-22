/**
 * Annual reports whose text can't be searched (decisions 2026-12-21): over
 * the storage limit, or with none of the standard sections (some foreign
 * companies file a free-form annual report as their 20-F). Such a filing gets
 * the status "failed", so it isn't offered for download again and doesn't
 * count as a year to search. Its numbers aren't affected.
 */
export type UnreadableReason = "too_large" | "no_sections";

export class UnreadableReportError extends Error {
  readonly reason: UnreadableReason;
  constructor(year: number, form: string, reason: UnreadableReason) {
    super(unreadableMessage([year], form, reason));
    this.name = "UnreadableReportError";
    this.reason = reason;
  }
}

/** The reason for a filing with status "failed": a report over the limit was never stored. */
export function unreadableReason(filing: { storage_path: string | null }): UnreadableReason {
  return filing.storage_path === null ? "too_large" : "no_sections";
}

/** The plain message a visitor sees. */
export function unreadableMessage(years: readonly number[], form: string, reason: UnreadableReason): string {
  const which = `${years.map((y) => `FY${y}`).join(", ")} ${form}`;
  return reason === "too_large"
    ? `${which}: over the 50 MB Filer can store, so the text can't be searched. The numbers still work.`
    : `${which}: Filer couldn't find the form's standard sections, so the text can't be searched. The numbers still work, and the report opens in the side panel.`;
}
