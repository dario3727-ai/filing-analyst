/**
 * Arranges risk_changes rows for the What changed screen. Pure.
 * Per year pair: new risks, then removed, then reworded, most material
 * first (then most words changed); unchanged risks only counted.
 * Each risk also says which 10-K to open it in (decisions 2026-12-02).
 */
import { edits, redline, type DiffOp } from "../risks/diff.ts";

export interface RiskChangeRecord {
  from_year: number;
  to_year: number;
  position: number;
  kind: "added" | "removed" | "modified" | "unchanged";
  category: string | null;
  old_title: string | null;
  new_title: string | null;
  old_text: string | null;
  new_text: string | null;
  diff: DiffOp[];
  words_added: number;
  words_removed: number;
  numbers_only: boolean;
  summary: string | null;
  materiality: "high" | "medium" | "low" | null;
}

export interface RiskItem {
  kind: "added" | "removed" | "modified";
  title: string;
  /** Set when a reworded risk's title changed too. */
  oldTitle: string | null;
  category: string | null;
  summary: string | null;
  materiality: "high" | "medium" | "low" | null;
  wordsAdded: number;
  wordsRemoved: number;
  numbersOnly: boolean;
  /** Reworded: how many places changed. */
  changes: number;
  /** Reworded: the risk's whole text by paragraph, with removed and added words in place. */
  redline: DiffOp[][];
  /** Added or removed: the risk's full text. */
  text: string | null;
  /**
   * Where to read it in the original 10-K: new and reworded risks in the newer year's 10-K (the current
   * wording), removed ones in the older year's (the last place they appear). `passageText` is the title
   * and text, for finding and highlighting it.
   */
  source: { fiscalYear: number; passageText: string } | null;
}

/** The heading is already shown above the text, so it is left out unless its wording changed. */
function redlineOf(r: RiskChangeRecord): DiffOp[][] {
  // The same "title, newline, text" that was compared (risks/changes.ts).
  const paragraphs = redline(r.diff, `${r.old_title}\n${r.old_text}`, `${r.new_title}\n${r.new_text}`);
  return r.old_title === r.new_title ? paragraphs.slice(1) : paragraphs;
}

function sourceOf(r: RiskChangeRecord): RiskItem["source"] {
  const [year, title, text] = r.kind === "removed" ? [r.from_year, r.old_title, r.old_text] : [r.to_year, r.new_title, r.new_text];
  const passageText = [title, text].filter((part): part is string => !!part && part.trim() !== "").join("\n\n");
  return passageText === "" ? null : { fiscalYear: year, passageText };
}

export interface RiskPairView {
  fromYear: number;
  toYear: number;
  items: RiskItem[];
  unchanged: number;
  counts: { added: number; removed: number; modified: number; high: number };
}

const KIND_ORDER = { added: 0, removed: 1, modified: 2 } as const;
const MATERIALITY_ORDER = { high: 0, medium: 1, low: 2 } as const;

export function buildRiskView(rows: readonly RiskChangeRecord[]): RiskPairView[] {
  const pairs = new Map<string, RiskChangeRecord[]>();
  for (const r of rows) {
    const key = `${r.from_year}-${r.to_year}`;
    pairs.set(key, [...(pairs.get(key) ?? []), r]);
  }
  return [...pairs.values()]
    .map((list) => {
      const changed = list.filter((r): r is RiskChangeRecord & { kind: RiskItem["kind"] } => r.kind !== "unchanged");
      const items = changed
        .map(
          (r): RiskItem => ({
            kind: r.kind,
            title: (r.new_title ?? r.old_title)!,
            oldTitle: r.kind === "modified" && r.old_title !== r.new_title ? r.old_title : null,
            category: r.category,
            summary: r.summary,
            materiality: r.materiality,
            wordsAdded: r.words_added,
            wordsRemoved: r.words_removed,
            numbersOnly: r.numbers_only,
            changes: r.kind === "modified" ? edits(r.diff).length : 0,
            redline: r.kind === "modified" ? redlineOf(r) : [],
            text: r.kind === "added" ? r.new_text : r.kind === "removed" ? r.old_text : null,
            source: sourceOf(r),
          }),
        )
        .sort(
          (a, b) =>
            KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
            MATERIALITY_ORDER[a.materiality ?? "low"] - MATERIALITY_ORDER[b.materiality ?? "low"] ||
            b.wordsAdded + b.wordsRemoved - (a.wordsAdded + a.wordsRemoved),
        );
      const first = list[0]!;
      return {
        fromYear: first.from_year,
        toYear: first.to_year,
        items,
        unchanged: list.length - changed.length,
        counts: {
          added: items.filter((i) => i.kind === "added").length,
          removed: items.filter((i) => i.kind === "removed").length,
          modified: items.filter((i) => i.kind === "modified").length,
          high: items.filter((i) => i.materiality === "high").length,
        },
      };
    })
    .sort((a, b) => b.toYear - a.toYear);
}
