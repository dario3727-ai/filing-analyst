/**
 * One year-to-year comparison of the Risk Factors, rendered on the server
 * from risk_changes: new, removed and reworded risks in their own colored
 * groups (change-groups.tsx), most material first, each with Claude's short
 * summary; the exact wording changes behind an arrow (wording-changes.tsx).
 * A book button before each risk opens it, highlighted, in the report panel
 * (decisions 2026-12-02).
 */
import { formatUsd } from "@/lib/text-load/estimate";
import type { ComparisonCost } from "@/lib/web/queries";
import type { YearPair } from "@/lib/web/risk-pairs";
import { buildRiskView, type RiskChangeRecord, type RiskItem } from "@/lib/web/risk-view";
import { ChangeGroups, type ChangeGroup } from "./change-groups";
import { CompareRisks } from "./compare-risks";
import { OpenPassageButton } from "./filing-panel";
import { SmallPrint } from "./page-section";
import { WordingChanges } from "./wording-changes";

/** The downloaded annual reports a risk can be opened in. */
export interface RiskFilings {
  ticker: string;
  /** Filing id by fiscal year. */
  idByYear: Record<number, number>;
  /** "10-K" or "20-F" by fiscal year. */
  formByYear: Record<number, string>;
}

const EDGE: Record<RiskItem["kind"], string> = { added: "border-green-600", removed: "border-red-600", modified: "border-blue-600" };
const MATERIALITY_TEXT = { high: "font-semibold text-black", medium: "text-gray-700", low: "text-gray-500" } as const;

function Item({ item, filings }: { item: RiskItem; filings: RiskFilings }) {
  const filingId = item.source ? filings.idByYear[item.source.fiscalYear] : undefined;
  return (
    <li className={`flex flex-col gap-1.5 border-l-4 pl-4 ${EDGE[item.kind]}`}>
      <p className="text-sm text-gray-500">
        {item.materiality && <span className={MATERIALITY_TEXT[item.materiality]}>{item.materiality[0]!.toUpperCase() + item.materiality.slice(1)} materiality</span>}
        {item.kind === "modified" && ` · +${item.wordsAdded} / −${item.wordsRemoved} words`}
        {item.category && ` · ${item.category}`}
      </p>
      <h4 className="font-semibold">
        {item.source && filingId !== undefined && (
          <OpenPassageButton
            filingId={filingId}
            ticker={filings.ticker}
            passageText={item.source.passageText}
            label={`Open in the FY${item.source.fiscalYear} ${filings.formByYear[item.source.fiscalYear] ?? "report"}: ${item.title}`}
          />
        )}
        {item.title}
      </h4>
      {item.oldTitle && <p className="text-sm text-gray-500">Was: {item.oldTitle}</p>}
      <p>{item.summary ?? <span className="text-gray-500">No summary for this one yet.</span>}</p>
      {item.changes > 0 && <WordingChanges changes={item.changes} redline={item.redline} />}
      {item.text && (
        <details className="text-[15px]">
          <summary className="cursor-pointer py-1.5 underline-offset-4 hover:underline">Show the full text</summary>
          <p className="mt-1 leading-relaxed whitespace-pre-wrap">{item.text}</p>
        </details>
      )}
    </li>
  );
}

const MODEL_NAMES: Record<string, string> = { "claude-haiku-5-5": "Claude Haiku 5.5", "claude-sonnet-5-5": "Claude Sonnet 5.5" };

/** "Summarized by Claude Haiku 5.5: 18 summaries for $0.0043.", from what the run recorded. */
function costLine(cost: ComparisonCost | undefined): string {
  // Older comparisons, made before the website could run them, have no recorded cost.
  if (!cost || cost.cost_usd === null || cost.summaries === 0) return "Summaries and materiality ratings are by AI (Claude); the changes themselves are found by comparing the two texts.";
  const model = cost.model ? (MODEL_NAMES[cost.model] ?? cost.model) : "Claude";
  return `Summaries and materiality ratings are by AI (${model}: ${cost.summaries} for ${formatUsd(cost.cost_usd)}); the changes themselves are found by comparing the two texts.`;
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
  const about: Record<RiskItem["kind"], string> = {
    added: `In the ${report(pair.to)}, but not in the ${report(pair.from)}.`,
    removed: `In the ${report(pair.from)}, but no longer in the ${report(pair.to)}.`,
    modified: "In both reports, with different wording.",
  };
  const groups = (["added", "removed", "modified"] as const).map((kind): ChangeGroup => {
    const items = view.items.filter((i) => i.kind === kind);
    return {
      kind,
      count: items.length,
      about: about[kind],
      list: (
        <ul className="flex flex-col gap-7">
          {items.map((item, i) => (
            <Item key={i} item={item} filings={filings} />
          ))}
        </ul>
      ),
    };
  });
  return (
    <>
      <p className="text-gray-700">
        {view.items.length === 0 ? "Nothing changed" : `${view.items.length} risk${view.items.length === 1 ? "" : "s"} changed`} between the{" "}
        {report(pair.from)} and the {report(pair.to)}; {view.unchanged} stayed the same.
      </p>
      <ChangeGroups key={pair.to} groups={groups} />
      <SmallPrint>{costLine(costs.find((c) => c.from_year === pair.from && c.to_year === pair.to))}</SmallPrint>
    </>
  );
}
