/**
 * How much of the red flags box is unfolded (decisions 2026-12-28). Adding
 * years to the tables never makes the box grow: it shows the flags of the
 * newest years, and those from years added since wait behind a line at the
 * bottom ("+ Two more red flags"). Pure.
 */
import { DEFAULT_NUMBER_YEARS } from "./years.ts";

/**
 * The unfolded years after the number of years shown changes: what the reader
 * unfolded stays, but a year taken away comes back folded.
 */
export function unfoldedAfter(unfolded: number, count: number): number {
  return Math.min(unfolded, Math.max(count, DEFAULT_NUMBER_YEARS));
}

/** Given each flag's age (0 = newest year): how many are visible, and how many wait behind the line. */
export function countFlags(ages: readonly number[], count: number, unfolded: number): { visible: number; folded: number } {
  const shown = ages.filter((a) => a < count);
  const visible = shown.filter((a) => a < unfolded).length;
  return { visible, folded: shown.length - visible };
}

const WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

/** "Two more red flags"; without "more" when none is visible yet. */
export function foldedLabel({ visible, folded }: { visible: number; folded: number }): string {
  return `${WORDS[folded] ?? folded}${visible > 0 ? " more" : ""} red flag${folded === 1 ? "" : "s"} in earlier years`;
}
