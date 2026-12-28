/** What Filer found inside each stored report: its sections and searchable passages, behind an arrow. */
import { itemNumber } from "@/lib/filings/items";
import type { FilingWithSections } from "@/lib/web/queries";
import { OpenFilingButton } from "./filing-panel";

const th = "border-b border-black py-2 pr-4 text-left font-medium";
const td = "border-b border-gray-200 py-2 pr-4 align-top";

export function ReportContents({ ticker, filings }: { ticker: string; filings: FilingWithSections[] }) {
  if (filings.length === 0) return null;
  return (
    <details>
      <summary className="cursor-pointer py-1.5">What Filer found in each report</summary>
      <div className="mt-2 overflow-x-auto">
        {/* Minimum width: on phones the table scrolls sideways instead of squeezing section titles into a sliver. */}
        <table className="w-full min-w-[40rem] border-collapse text-sm">
          <thead>
            <tr>
              <th className={th}>Report</th>
              <th className={th}>Filed</th>
              <th className={th}>Sections (pages · words)</th>
              <th className={`${th} text-right`}>Passages</th>
            </tr>
          </thead>
          <tbody>
            {filings.map((f) => (
              <tr key={f.id}>
                <td className={td}>
                  <OpenFilingButton filingId={Number(f.id)} ticker={ticker}>
                    FY{f.fiscal_year} {f.form}
                  </OpenFilingButton>
                  <div className="text-xs text-gray-500">period ends {f.period_end}</div>
                </td>
                <td className={td}>{f.filed_at}</td>
                <td className={td}>
                  {f.sections.length === 0 ? (
                    "none"
                  ) : (
                    <ul>
                      {[...f.sections]
                        .sort((a, b) => a.page_start - b.page_start)
                        .map((s) => (
                          <li key={s.item}>
                            Item {itemNumber(s.item, f.form)}: {s.title} ({s.page_end > 1 && `p. ${s.page_start}–${s.page_end} · `}
                            {s.word_count.toLocaleString("en-US")})
                          </li>
                        ))}
                    </ul>
                  )}
                </td>
                <td className={`${td} text-right tabular-nums`}>{f.passages ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
