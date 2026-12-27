/**
 * What changed: Risk Factors compared year over year, rendered on the
 * server from risk_changes (milestone 5). Bare-bones like the rest of the
 * page: new, removed and reworded risks, most material first, each with
 * Claude's one-line summary; the full text, with wording changes marked in
 * place, behind a toggle.
 * A book button before each risk opens it, highlighted, in the 10-K panel
 * (decisions 2026-12-02).
 */
import { Fragment } from "react";
import { reportName } from "@/lib/filings/forms";
import { formatUsd } from "@/lib/text-load/estimate";
import type { ComparisonCost } from "@/lib/web/queries";
import { CompareRisks } from "./compare-risks";
import { buildRiskView, type RiskChangeRecord, type RiskItem } from "@/lib/web/risk-view";
import { OpenPassageButton } from "./filing-panel";

/** The downloaded annual reports a risk can be opened in. */
export interface RiskFilings {
  ticker: string;
  /** Filing id by fiscal year. */
  idByYear: Record<number, number>;
  /** "10-K" or "20-F" by fiscal year. */
  formByYear: Record<number, string>;
}

const KIND_LABEL: Record<RiskItem["kind"], string> = { added: "New", removed: "Removed", modified: "Reworded" };
const REMOVED = "bg-red-50 text-red-800";
const ADDED = "bg-green-50 text-green-800 no-underline";

function Materiality({ value }: { value: RiskItem["materiality"] }) {
  if (!value) return <span className="text-gray-400">not rated</span>;
  return <span className={value === "high" ? "font-semibold text-red-700" : value === "medium" ? "text-amber-700" : "text-gray-500"}>{value}</span>;
}

function Item({ item, filings }: { item: RiskItem; filings: RiskFilings }) {
  const filingId = item.source ? filings.idByYear[item.source.fiscalYear] : undefined;
  return (
    <li className="border-b border-gray-200 py-2">
      <p className="text-xs text-gray-500">
        {KIND_LABEL[item.kind]} · materiality <Materiality value={item.materiality} />
        {item.kind === "modified" && ` · +${item.wordsAdded} / −${item.wordsRemoved} words`}
        {item.category && ` · ${item.category}`}
      </p>
      <p className="font-medium">
        {item.source && filingId !== undefined && (
          <OpenPassageButton
            filingId={filingId}
            ticker={filings.ticker}
            passageText={item.source.passageText}
            label={`Open in the FY${item.source.fiscalYear} ${filings.formByYear[item.source.fiscalYear] ?? "report"}: ${item.title}`}
          />
        )}
        {item.title}
      </p>
      {item.oldTitle && <p className="text-xs text-gray-500">Was: {item.oldTitle}</p>}
      <p className="text-sm">{item.summary ?? <span className="text-gray-400">No summary yet (run npm run risks again).</span>}</p>
      {item.changes > 0 && (
        <details className="mt-1 text-xs">
          <summary className="cursor-pointer text-gray-600">
            Show the full text with {item.changes === 1 ? "its 1 wording change" : `its ${item.changes} wording changes`} marked
          </summary>
          <p className="mt-1 text-gray-500">
            <del className={REMOVED}>Removed</del> <ins className={ADDED}>Added</ins>
          </p>
          <div className="mt-1 flex flex-col gap-2 text-sm">
            {item.redline.map((paragraph, i) => (
              <p key={i}>
                {paragraph.map((part, j) => (
                  <Fragment key={j}>
                    {j > 0 && " "}
                    {part.op === "delete" ? <del className={REMOVED}>{part.text}</del> : part.op === "insert" ? <ins className={ADDED}>{part.text}</ins> : part.text}
                  </Fragment>
                ))}
              </p>
            ))}
          </div>
        </details>
      )}
      {item.text && (
        <details className="mt-1 text-xs">
          <summary className="cursor-pointer text-gray-600">Show the full text</summary>
          <p className="mt-1 whitespace-pre-wrap">{item.text}</p>
        </details>
      )}
    </li>
  );
}

const MODEL_NAMES: Record<string, string> = { "claude-haiku-5-5": "Claude Haiku 5.5", "claude-sonnet-5-5": "Claude Sonnet 5.5" };

/** "Summarized by Claude Haiku 5.5: 18 summaries for $0.0043", from what the run recorded. */
function costLine(cost: ComparisonCost | undefined): string | null {
  // No line for a run that made no summaries (e.g. one that found no risks before a parser fix).
  if (!cost || cost.cost_usd === null || cost.summaries === 0) return null;
  const model = cost.model ? (MODEL_NAMES[cost.model] ?? cost.model) : "Claude";
  return `Summarized by ${model}: ${cost.summaries} ${cost.summaries === 1 ? "summary" : "summaries"} for ${formatUsd(cost.cost_usd)}`;
}

interface RiskChangesProps {
  rows: readonly RiskChangeRecord[];
  filings: RiskFilings;
  costs: readonly ComparisonCost[];
  /** Back-to-back shown years with no comparison stored, which a Compare button offers. */
  missing: [number, number][];
}

export function RiskChanges({ rows, filings, costs, missing }: RiskChangesProps) {
  const pairs = buildRiskView(rows);
  const nameOf = (years: number[]) => reportName(years.flatMap((y) => filings.formByYear[y] ?? []));
  const compare = missing.length > 0 ? <CompareRisks ticker={filings.ticker} missing={missing} /> : null;
  // Compared, but no separate risks were found in Item 1A (a layout the splitter doesn't read yet).
  const empty = costs.filter((c) => !pairs.some((p) => p.fromYear === c.from_year && p.toYear === c.to_year));
  const emptyNote =
    empty.length > 0 ? (
      <p className="text-sm text-gray-600">
        {empty.map((c) => `FY${c.from_year} → FY${c.to_year}`).join(", ")}: Filer couldn&apos;t find separate risks in the Risk Factors
        of these {nameOf(empty.flatMap((c) => [c.from_year, c.to_year]))}s, so there is nothing to compare. The text is still searchable in Ask the filings.
      </p>
    ) : null;
  if (pairs.length === 0 && !compare && !emptyNote) {
    return <p className="text-sm text-gray-600">What changed compares two back-to-back years, and only one is shown.</p>;
  }
  return (
    <div className="flex flex-col gap-6">
      {compare}
      {emptyNote}
      {pairs.map((p) => (
        <div key={`${p.fromYear}-${p.toYear}`}>
          <h3 className="font-semibold">
            FY{p.fromYear} → FY{p.toYear} {nameOf([p.fromYear, p.toYear])}
          </h3>
          <p className="text-xs text-gray-600">
            {p.counts.added} new · {p.counts.removed} removed · {p.counts.modified} reworded ({p.counts.high} rated high) · {p.unchanged} unchanged
          </p>
          {costLine(costs.find((c) => c.from_year === p.fromYear && c.to_year === p.toYear)) && (
            <p className="text-xs text-gray-500">{costLine(costs.find((c) => c.from_year === p.fromYear && c.to_year === p.toYear))}</p>
          )}
          <ul>
            {p.items.map((item, i) => (
              <Item key={i} item={item} filings={filings} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
