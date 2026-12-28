/**
 * The year tiles at the top of the Text tab: which annual reports Filer is
 * using, which can be added, and what adding one needs (decisions
 * 2026-12-27). Pure.
 *
 * Filer reads one unbroken run of years, because What changed compares each
 * report with the one before it. So picking a year further away also picks
 * the years in between, instead of refusing the choice.
 */
import { MAX_YEARS_PER_LOAD } from "../text-load/estimate.ts";
import { describeYears } from "./years.ts";

/**
 * in_use: downloaded and searched. saved: downloaded, but cut off from the
 * newer reports by a missing year. available: can be added. unreadable:
 * tried, and its text can't be searched.
 */
export type TileState = "in_use" | "saved" | "available" | "unreadable";

export interface ReportTile {
  year: number;
  form: string;
  filingId: number;
  state: TileState;
  /** Whether there is a stored document to open in the side panel. */
  canOpen: boolean;
}

export interface TileFiling {
  id: number;
  fiscal_year: number;
  form: string;
  status: string;
  storage_path: string | null;
}

/** One tile per annual report Filer can read the text of, newest first. */
export function reportTiles(filings: readonly TileFiling[], inUse: readonly number[]): ReportTile[] {
  return [...filings]
    .sort((a, b) => b.fiscal_year - a.fiscal_year)
    .map((f) => ({
      year: f.fiscal_year,
      form: f.form,
      filingId: Number(f.id),
      state: f.status === "failed" ? "unreadable" : f.status !== "embedded" ? "available" : inUse.includes(f.fiscal_year) ? "in_use" : "saved",
      canOpen: f.storage_path !== null,
    }));
}

export interface Addition {
  /** Years to download, oldest first. */
  years: number[];
  /** The ones the reader didn't pick, needed to keep the years back to back. */
  alsoNeeded: number[];
  /** Why this year can't be added now; null when it can. */
  problem: string | null;
}

/** What has to be downloaded for `picked` to join the reports in use. */
export function additionFor(picked: number, tiles: readonly ReportTile[]): Addition {
  const stateOf = new Map(tiles.map((t) => [t.year, t.state]));
  const inUse = tiles.filter((t) => t.state === "in_use").map((t) => t.year);
  // With nothing in use yet, the run starts at the newest report that can be read.
  const readable = tiles.filter((t) => t.state !== "unreadable").map((t) => t.year);
  const newest = Math.max(...(inUse.length > 0 ? inUse : readable));
  const oldest = inUse.length > 0 ? Math.min(...inUse) : newest + 1;

  const [from, to] = picked < oldest ? [picked, oldest - 1] : [newest + 1, picked];
  const span: number[] = [];
  for (let y = from; y <= to; y++) span.push(y);

  const blocked = span.filter((y) => !stateOf.has(y) || stateOf.get(y) === "unreadable");
  const years = span.filter((y) => stateOf.get(y) === "available");
  const alsoNeeded = years.filter((y) => y !== picked);
  let problem: string | null = null;
  if (blocked.length > 0) {
    const reason = blocked.every((y) => !stateOf.has(y)) ? "isn't listed at the SEC" : "can't be read";
    problem = `FY${picked} can't be added: FY${describeYears(blocked)} ${reason}, and Filer needs back-to-back years.`;
  } else if (years.length > MAX_YEARS_PER_LOAD) {
    problem = `Adding FY${picked} needs ${years.length} reports, and Filer adds at most ${MAX_YEARS_PER_LOAD} at a time. Pick a closer year first.`;
  }
  return { years, alsoNeeded, problem };
}
