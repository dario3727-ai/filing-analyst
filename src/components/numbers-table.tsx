/**
 * Key financials and Ratios: one row per figure, one column per fiscal year,
 * and a small line of every stored year at the end. All years are in the
 * page; YearCell hides the ones the reader hasn't asked for. On a phone the
 * trend column is left out and the years scroll inside the table's own box.
 *
 * When switched on, Key financials also show how much each figure changed, in a narrow column
 * between the two years (under the figure on a phone, where there is no room).
 */
import type { Footnotes } from "@/lib/web/report";
import { describeChange } from "@/lib/web/year-change";
import { Fragment } from "react";
import { ChangeCell, ChangeShown, PairedYearCell } from "./numbers-years";
import { TrendLine } from "./trend-line";

export interface NumbersTableRow {
  id: string;
  label: string;
  about?: string;
  footnotes: number[];
  /** One per year, oldest first. */
  cells: {
    text: string;
    value: number | null;
    muted: boolean;
    title?: string;
    footnotes: number[];
    /** Change from the year before, and the two figures it compares; null when it can't be measured. */
    change?: { fraction: number; title: string } | null;
  }[];
}

const cell = "border-b border-gray-200 py-2.5 align-top font-normal";
const head = "border-b border-black py-2.5 font-medium";
// The label column stays put while a wide (up to 10-year) table scrolls sideways.
const label = "sticky left-0 z-[1] min-w-32 bg-white sm:min-w-36 pr-2 text-left";
const number = "pl-2 text-right sm:pl-3 whitespace-nowrap";
const trend = "hidden sm:table-cell";
const between = "hidden pl-4 text-right whitespace-nowrap sm:table-cell";
// A figure with its change on the left: as narrow as its text, so spare width
// goes before the change and the two read as a pair.
const paired = "pl-2 text-right whitespace-nowrap sm:w-px sm:pl-1.5";

const CHANGE_STYLE = {
  up: { color: "text-green-700", says: "Up", arrow: "M6 10V2M2.5 5.5 6 2l3.5 3.5" },
  down: { color: "text-red-700", says: "Down", arrow: "M6 2v8M2.5 6.5 6 10l3.5-3.5" },
  same: { color: "text-gray-500", says: "Unchanged,", arrow: null },
} as const;

function Change({ change }: { change: { fraction: number; title: string } }) {
  const { direction, text } = describeChange(change.fraction);
  const { color, says, arrow } = CHANGE_STYLE[direction];
  return (
    <span title={change.title} className={`inline-flex items-center gap-0.5 text-[13px] ${color}`}>
      <span className="sr-only">{says}</span>
      {arrow && (
        <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={arrow} />
        </svg>
      )}
      {text}
    </span>
  );
}

function Sup({ notes }: { notes: number[] }) {
  return notes.length > 0 ? <sup className="text-gray-500">{notes.join(",")}</sup> : null;
}

export function NumbersTable({ title, years, rows, notes }: { title: string; years: number[]; rows: NumbersTableRow[]; notes: Footnotes }) {
  const newest = years.at(-1)!;
  const list = notes.list();
  const span = `${years[0]} to ${newest}`;
  const withChanges = rows.some((r) => r.cells.some((c) => c.change !== undefined));
  return (
    <>
      {/* relative: keeps the screen-reader text (absolutely placed) inside this box, or it would widen the page. */}
      <div className="relative overflow-x-auto" role="region" aria-label={title} tabIndex={0}>
        {/* Separate borders: collapsed ones don't travel with a sticky column. */}
        <table className="w-full border-separate border-spacing-0 text-[15px] tabular-nums">
          <thead>
            <tr>
              <th scope="col" className={`${head} ${label}`}>
                Fiscal year
              </th>
              {years.map((y, i) => (
                <Fragment key={y}>
                  {/* Shown only when the year before is: its age decides. */}
                  {withChanges && i > 0 && (
                    <ChangeCell age={newest - years[i - 1]!} header className={`${head} ${between}`}>
                      <span className="sr-only">
                        Change, {years[i - 1]} to {y}
                      </span>
                    </ChangeCell>
                  )}
                  <PairedYearCell age={newest - y} header className={head} paired={withChanges && i > 0 ? paired : number} alone={number}>
                    {y}
                  </PairedYearCell>
                </Fragment>
              ))}
              {years.length > 1 && (
                <th scope="col" className={`${head} ${number} ${trend}`}>
                  {span}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <th scope="row" className={`${cell} ${label}`}>
                  {row.label}
                  <Sup notes={row.footnotes} />
                  {row.about && <span className="block max-w-xs text-[13px] leading-snug text-gray-500">{row.about}</span>}
                </th>
                {row.cells.map((c, i) => (
                  <Fragment key={years[i]}>
                    {withChanges && i > 0 && (
                      <ChangeCell age={newest - years[i - 1]!} className={`${cell} ${between}`}>
                        {c.change && <Change change={c.change} />}
                      </ChangeCell>
                    )}
                    <PairedYearCell
                      age={newest - years[i]!}
                      className={`${cell} ${c.muted ? "text-gray-500" : ""}`}
                      paired={withChanges && i > 0 ? paired : number}
                      alone={number}
                      title={c.title}
                    >
                      {c.text}
                      <Sup notes={c.footnotes} />
                      {c.change && (
                        <ChangeShown age={newest - years[i]!}>
                          <span className="block sm:hidden">
                            <Change change={c.change} />
                          </span>
                        </ChangeShown>
                      )}
                    </PairedYearCell>
                  </Fragment>
                ))}
                {years.length > 1 && (
                  <td className={`${cell} ${number} ${trend}`}>
                    <TrendLine values={row.cells.map((c) => c.value)} label={`${row.label}, ${span}: ${row.cells.map((c) => c.text).join(", ")}`} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {list.length > 0 && (
        <ol className="list-none text-[13px] text-gray-600">
          {list.map((n) => (
            <li key={n.n}>
              <sup>{n.n}</sup> {n.text}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
