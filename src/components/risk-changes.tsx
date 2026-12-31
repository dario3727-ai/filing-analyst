/**
 * One year-to-year comparison of the Risk Factors, rendered on the server
 * from risk_changes: new, then removed, then reworded risks
 * (change-groups.tsx), most material first, each saying which it is, with
 * Claude's short summary; the exact wording changes behind an arrow (wording-changes.tsx).
 * A book button before each risk opens it, highlighted, in the report panel
 * (decisions 2026-12-02).
 */
import type { ComparisonCost } from "@/lib/web/queries";
import type { YearPair } from "@/lib/web/risk-pairs";
import { buildRiskView, type RiskChangeRecord, type RiskItem } from "@/lib/web/risk-view";
import { ChangeGroups, type ChangeGroup } from "./change-groups";
import { KIND_STYLE } from "./change-kind";
import { CompareRisks } from "./compare-risks";
import { OpenPassageButton, SmallBookIcon } from "./filing-panel";
import { SmallPrint } from "./page-section";
import { ReportText } from "./report-text";
import { WordingChanges } from "./wording-changes";

/** The downloaded annual reports a risk can be opened in. */
export interface RiskFilings {
  ticker: string;
  /** Filing id by fiscal year. */
  idByYear: Record<number, number>;
  /** "10-K" or "20-F" by fiscal year. */
  formByYear: Record<number, string>;
}

const MATERIALITY_TEXT = { high: "font-semibold text-black", medium: "text-gray-700", low: "text-gray-500" } as const;

function Item({ item, filings }: { item: RiskItem; filings: RiskFilings }) {
  const filingId = item.source ? filings.idByYear[item.source.fiscalYear] : undefined;
  const { label, text } = KIND_STYLE[item.kind];
  return (
    <li className="flex flex-col gap-1.5 py-7 first:pt-0 last:pb-0">
      <p className="text-sm text-gray-500">
        <span className={`font-semibold ${text}`}>{label}</span>
        {item.materiality && (
          <>
            {" · "}
            <span className={MATERIALITY_TEXT[item.materiality]}>{item.materiality[0]!.toUpperCase() + item.materiality.slice(1)} materiality</span>
          </>
        )}
        {item.kind === "modified" && ` · +${item.wordsAdded} / −${item.wordsRemoved} words`}
        {item.category && ` · ${item.category}`}
      </p>
      <h3 className="font-semibold">
        {item.source && filingId !== undefined && (
          <OpenPassageButton
            filingId={filingId}
            ticker={filings.ticker}
            passageText={item.source.passageText}
            label={`Open in the FY${item.source.fiscalYear} ${filings.formByYear[item.source.fiscalYear] ?? "report"}: ${item.title}`}
          />
        )}
        {item.title}
      </h3>
      {item.oldTitle && <p className="text-sm text-gray-500">Was: {item.oldTitle}</p>}
      <p>{item.summary ?? <span className="text-gray-500">No summary for this one yet.</span>}</p>
      {item.changes > 0 && <WordingChanges changes={item.changes} redline={item.redline} />}
      {item.text && (
        <details className="text-[15px]">
          <summary className="cursor-pointer py-1.5 underline-offset-4 hover:underline">Show the full text</summary>
          <ReportText>
            <p className="whitespace-pre-wrap">{item.text}</p>
          </ReportText>
        </details>
      )}
    </li>
  );
}

const MODEL_NAMES: Record<string, string> = { "claude-haiku-5-5": "Claude Haiku 5.5", "claude-sonnet-5-5": "Claude Sonnet 5.5" };

/** Says which parts are AI, naming the model when the run recorded it (older comparisons didn't). */
function aiNote(model: string | null | undefined): string {
  const name = model ? (MODEL_NAMES[model] ?? model) : "Claude";
  return `Summaries and materiality ratings are by AI (${name}); the changes themselves are found by comparing the two texts.`;
}

interface RiskChangesProps {
  pair: YearPair;
  rows: readonly RiskChangeRecord[];
  filings: RiskFilings;
  costs: readonly ComparisonCost[];
  /** Pairs in use with no comparison stored; the chosen one gets a Compare button. */
  uncompared: readonly YearPair[];
}

export function RiskChanges({ pair, rows, filings, costs, uncompared }: RiskChangesProps) {
  if (uncompared.some((p) => p.to === pair.to)) {
    return <CompareRisks ticker={filings.ticker} missing={uncompared.map((p): [number, number] => [p.from, p.to])} />;
  }
  const report = (year: number) => `FY${year} ${filings.formByYear[year] ?? "report"}`;
  const view = buildRiskView(rows)[0];
  // Compared, but no separate risks were found (a layout the splitter doesn't read yet).
  if (!view) {
    return (
      <p>
        Filer couldn&apos;t find separate risks in the Risk Factors of the {report(pair.from)} and {report(pair.to)}, so there is nothing to
        compare. The text is still searchable in Ask the filings.
      </p>
    );
  }
  const groups = (["added", "removed", "modified"] as const).map((kind): ChangeGroup => {
    const items = view.items.filter((i) => i.kind === kind);
    return {
      kind,
      count: items.length,
      list: (
        <ul className="divide-y divide-gray-400">
          {items.map((item, i) => (
            <Item key={i} item={item} filings={filings} />
          ))}
        </ul>
      ),
    };
  });
  return (
    <>
      {/* Three zeros alone would look like something is missing. */}
      {view.items.length === 0 && (
        <p className="text-gray-700">
          No risk factor changed between the {report(pair.from)} and the {report(pair.to)}.
        </p>
      )}
      {view.items.length > 0 && (
        <SmallPrint>
          Click{" "}
          <span role="img" aria-label="the book icon" className="mx-0.5 inline-flex rounded border border-gray-300 px-1 py-0.5 align-middle text-gray-700">
            <SmallBookIcon />
          </span>{" "}
          to see text
        </SmallPrint>
      )}
      <ChangeGroups key={pair.to} groups={groups} />
      <SmallPrint>{aiNote(costs.find((c) => c.from_year === pair.from && c.to_year === pair.to)?.model)}</SmallPrint>
    </>
  );
}
