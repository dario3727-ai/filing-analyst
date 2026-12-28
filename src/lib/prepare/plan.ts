/**
 * What a company still needs before its page opens (decisions 2026-12-27):
 * its numbers; two annual reports to search and compare, when none are
 * downloaded; the risk factor comparisons of the years in use; and the
 * intro. The page and the browser's loader (prepare.ts) follow this same
 * rule. Pure.
 */
import { readsText } from "../filings/forms.ts";
import { introState, type IntroFiling, type IntroRow } from "../intro/state.ts";

export interface PlanReport {
  year: number;
  form: string;
}

export interface LoadPlan {
  /** The company isn't loaded at all. */
  numbers: boolean;
  /** Annual reports in use already, newest first. */
  inUse: PlanReport[];
  /** Annual reports to download, newest first. */
  reports: PlanReport[];
  /** Pairs of years in use whose risk factors aren't compared yet. */
  pairs: number;
  intro: boolean;
}

export const NOT_LOADED: LoadPlan = { numbers: true, inUse: [], reports: [], pairs: 0, intro: false };

export interface PlanInput {
  filings: readonly IntroFiling[];
  intros: readonly IntroRow[];
  /** Years in use: the latest unbroken run of downloaded reports. */
  textYears: readonly number[];
  uncompared: number;
}

/** Which parts the site may load now: the TEXT_LOADS_ENABLED and INTROS_ENABLED switches. */
export interface PlanSwitches {
  text: boolean;
  intros: boolean;
}

/** After this many reports that can't be read, with none that can, Filer stops trying older ones: they share a layout. */
const GIVE_UP_AFTER = 2;

/**
 * The two newest reports when none are in use. When only the newest is (a
 * load that stopped halfway), the one before it, so there is a comparison.
 * Any other downloaded reports are used as they are.
 */
export function reportsToLoad(filings: readonly IntroFiling[], textYears: readonly number[]): PlanReport[] {
  const withText = filings.filter((f) => readsText(f.form)).sort((a, b) => b.fiscal_year - a.fiscal_year);
  const readable = withText.filter((f) => f.status !== "failed");
  const newest = readable[0];
  if (!newest || textYears.length > 1) return [];
  if (textYears.length === 1 && textYears[0] !== newest.fiscal_year) return [];
  if (textYears.length === 0 && withText.length - readable.length >= GIVE_UP_AFTER) return [];
  return [newest, readable.find((f) => f.fiscal_year === newest.fiscal_year - 1)]
    .filter((f) => f !== undefined)
    .filter((f) => !textYears.includes(f.fiscal_year))
    .map((f) => ({ year: f.fiscal_year, form: f.form }));
}

export function loadPlan(input: PlanInput, on: PlanSwitches): LoadPlan {
  const intro = introState(input.filings, input.intros);
  return {
    numbers: false,
    inUse: input.filings
      .filter((f) => input.textYears.includes(f.fiscal_year))
      .sort((a, b) => b.fiscal_year - a.fiscal_year)
      .map((f) => ({ year: f.fiscal_year, form: f.form })),
    reports: on.text ? reportsToLoad(input.filings, input.textYears) : [],
    pairs: on.text ? input.uncompared : 0,
    // An intro from an earlier report stays up while a new one is written, so it isn't waited for.
    intro: on.intros && intro.write !== null && intro.shown === null,
  };
}

export function isReady(plan: LoadPlan): boolean {
  return !plan.numbers && plan.reports.length === 0 && plan.pairs === 0 && !plan.intro;
}
