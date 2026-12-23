/**
 * The intro at the top of a company's page (decisions 2026-12-23): one
 * paragraph, with a book button after each sentence for every passage it
 * came from, opening it in the report panel.
 */
import { introState, type IntroRow } from "@/lib/intro/state";
import type { FilingWithSections } from "@/lib/web/queries";
import { OpenPassageButton } from "./filing-panel";
import { WriteIntro } from "./write-intro";

export function CompanyIntro({ ticker, filings, intros }: { ticker: string; filings: FilingWithSections[]; intros: IntroRow[] }) {
  const { shown, write, note } = introState(filings, intros);
  if (!shown && !write && !note) return null;
  const from = shown && `FY${shown.filing.fiscal_year} ${shown.filing.form}`;
  return (
    <div className="flex max-w-3xl flex-col gap-1">
      {shown && (
        <>
          <p className="leading-relaxed">
            {shown.sentences.map((s, i) => (
              <span key={i}>
                {s.text}
                {s.sources.map((source, n) => (
                  <span key={n} className={n === 0 ? "ml-1" : ""}>
                    <OpenPassageButton
                      filingId={Number(shown.filing.id)}
                      ticker={ticker}
                      passageText={source}
                      label={`Open source ${s.sources.length > 1 ? `${n + 1} of ${s.sources.length} ` : ""}for sentence ${i + 1} in the ${from}`}
                    />
                  </span>
                ))}{" "}
              </span>
            ))}
          </p>
          <p className="text-xs text-gray-500">Written by AI (Claude) from the Business section of the {from}. Each book opens a passage its sentence came from.</p>
        </>
      )}
      {write && <WriteIntro key={write.id} ticker={ticker} report={`FY${write.fiscal_year} ${write.form}`} quiet={shown !== null} />}
      {note && <p className="text-sm text-gray-500">{note}</p>}
    </div>
  );
}
