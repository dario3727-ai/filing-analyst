/**
 * Key financials and Ratios: one row per figure, one column per fiscal year,
 * and a small line of every stored year at the end. All years are in the
 * page; YearCell hides the ones the reader hasn't asked for. On a phone the
 * trend column is left out and the years scroll inside the table's own box.
 */
import type { Footnotes } from "@/lib/web/report";
import { YearCell } from "./numbers-years";
import { TrendLine } from "./trend-line";

export interface NumbersTableRow {
  id: string;
  label: string;
  about?: string;
  footnotes: number[];
  /** One per year, oldest first. */
  cells: { text: string; value: number | null; muted: boolean; title?: string; footnotes: number[] }[];
}

const cell = "border-b border-gray-200 py-2.5 align-top font-normal";
const head = "border-b border-black py-2.5 font-medium";
// The label column stays put while a wide (up to 10-year) table scrolls sideways.
const label = "sticky left-0 z-[1] min-w-36 bg-white pr-2 text-left";
const number = "pl-3 text-right whitespace-nowrap";
const trend = "hidden sm:table-cell";

function Sup({ notes }: { notes: number[] }) {
  return notes.length > 0 ? <sup className="text-gray-500">{notes.join(",")}</sup> : null;
}

export function NumbersTable({ title, years, rows, notes }: { title: string; years: number[]; rows: NumbersTableRow[]; notes: Footnotes }) {
  const newest = years.at(-1)!;
  const list = notes.list();
  const span = `${years[0]} to ${newest}`;
  return (
    <>
      <div className="overflow-x-auto" role="region" aria-label={title} tabIndex={0}>
        {/* Separate borders: collapsed ones don't travel with a sticky column. */}
        <table className="w-full border-separate border-spacing-0 text-[15px] tabular-nums">
          <thead>
            <tr>
              <th scope="col" className={`${head} ${label}`}>
                Fiscal year
              </th>
              {years.map((y) => (
                <YearCell key={y} age={newest - y} header className={`${head} ${number}`}>
                  {y}
                </YearCell>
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
                  <YearCell key={years[i]} age={newest - years[i]!} className={`${cell} ${number} ${c.muted ? "text-gray-500" : ""}`} title={c.title}>
                    {c.text}
                    <Sup notes={c.footnotes} />
                  </YearCell>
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
