/**
 * What a company page shows where the intro goes, and whether one still has
 * to be written (decisions 2026-12-23). Used by the page and by the server
 * route, so both follow the same rule. Pure.
 *  - Only the newest annual report counts. Its intro is kept until a newer
 *    report arrives; then the old one stays up until the new one is ready.
 *  - A report Filer can't read gives a one-line reason instead.
 */
import { readsText } from "../filings/forms.ts";
import type { IntroSentence } from "./write.ts";

export interface IntroRow {
  filing_id: number;
  status: "written" | "no_business" | "rejected";
  sentences: IntroSentence[];
}

export interface IntroFiling {
  id: number;
  fiscal_year: number;
  form: string;
  status: string;
}

export interface IntroState {
  /** The newest intro there is, with the report it came from. */
  shown: { filing: IntroFiling; sentences: IntroSentence[] } | null;
  /** The report to write one from now, if any. */
  write: IntroFiling | null;
  /** Why there's no intro and won't be one from this report. */
  note: string | null;
}

export function introState(filings: readonly IntroFiling[], intros: readonly IntroRow[]): IntroState {
  const newestFirst = [...filings].sort((a, b) => b.fiscal_year - a.fiscal_year);
  const newest = newestFirst[0];
  if (!newest) return { shown: null, write: null, note: null };

  const rowFor = (f: IntroFiling) => intros.find((i) => Number(i.filing_id) === Number(f.id));
  const withIntro = newestFirst.find((f) => rowFor(f)?.status === "written");
  const shown = withIntro ? { filing: withIntro, sentences: rowFor(withIntro)!.sentences } : null;

  const report = `FY${newest.fiscal_year} ${newest.form}`;
  const because = (note: string): IntroState => ({ shown, write: null, note: shown ? null : note });
  const row = rowFor(newest);
  if (row?.status === "written") return { shown, write: null, note: null };
  if (!readsText(newest.form)) return because(`No introduction: Filer doesn't read the text of a Form ${newest.form} yet.`);
  if (newest.status === "failed" || row?.status === "no_business") return because(`No introduction: Filer couldn't read a Business section in the ${report}.`);
  if (row?.status === "rejected") return because(`No introduction: the drafts from the ${report} didn't pass Filer's checks.`);
  return { shown, write: newest, note: null };
}
