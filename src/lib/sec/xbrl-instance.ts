/**
 * Reads the figures out of one filing's own XBRL file (phase 3, decisions
 * 2026-12-21). The SEC's company-facts file normally has every figure, but in
 * December 2026 it lacked the IFRS annual reports filed since that April. The same
 * figures are in the "extracted instance" the SEC stores beside the report:
 * tsm-20251231.htm → tsm-20251231_htm.xml.
 *
 * The file has three kinds of element:
 *   <context id="c-1">  who and when: the period, plus a <segment> when the
 *                       figure is only for a part (one country, one product)
 *   <unit id="twd">     the currency, or currency per share
 *   <ifrs-full:Revenue contextRef="c-1" unitRef="twd" decimals="-5">3809054300000</...>
 * Only whole-company figures are kept (contexts without a segment), as in the
 * company-facts file. The files are 8 to 48 MB, so this scans the text with
 * patterns instead of building a document tree.
 */
import type { RawFact } from "./companyfacts.ts";

const CONTEXT = /<(?:\w+:)?context\s[^>]*?\bid="([^"]+)"[^>]*>([\s\S]*?)<\/(?:\w+:)?context>/g;
const UNIT = /<(?:\w+:)?unit\s[^>]*?\bid="([^"]+)"[^>]*>([\s\S]*?)<\/(?:\w+:)?unit>/g;
/** A numeric fact in a standard taxonomy; a company's own tags are skipped. Nil facts are self-closing, so they don't match. */
const FACT = /<(us-gaap|ifrs-full):([A-Za-z0-9_]+)\s([^>]*[^>/])>\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s*<\//g;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function childText(xml: string, name: string): string | undefined {
  return new RegExp(`<(?:\\w+:)?${name}>\\s*([^<\\s]+)\\s*<`).exec(xml)?.[1];
}

/** "iso4217:TWD" → "TWD"; a divide → "TWD/shares": the names the company-facts file uses. */
function unitName(xml: string): string | undefined {
  const measures = [...xml.matchAll(/<(?:\w+:)?measure>\s*([^<\s]+)\s*</g)].map((m) => m[1]!.replace(/^.*:/, ""));
  const divided = /<(?:\w+:)?divide>/.test(xml);
  if (measures.length !== (divided ? 2 : 1)) return undefined;
  return measures.join("/");
}

const attribute = (attributes: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attributes)?.[1];

/** The instance file's name for a report's main document, or null when that isn't an HTML file. */
export function instanceFileName(primaryDocument: string): string | null {
  return /\.html?$/i.test(primaryDocument) ? primaryDocument.replace(/\.(html?)$/i, "_$1.xml") : null;
}

export function parseXbrlInstance(xml: string, filing: { accession: string; form: string; filed: string }): RawFact[] {
  const periods = new Map<string, { start: string | null; end: string }>();
  for (const [, id, body] of xml.matchAll(CONTEXT)) {
    if (/<(?:\w+:)?(?:segment|scenario)[\s>]/.test(body!)) continue;
    const instant = childText(body!, "instant");
    const start = instant === undefined ? childText(body!, "startDate") : null;
    const end = instant ?? childText(body!, "endDate");
    if (start === undefined || end === undefined || !DATE.test(end) || (start !== null && !DATE.test(start))) continue;
    periods.set(id!, { start, end });
  }
  const units = new Map<string, string>();
  for (const [, id, body] of xml.matchAll(UNIT)) {
    const name = unitName(body!);
    if (name) units.set(id!, name);
  }

  // A report often repeats a figure rounded ("$3.8 trillion"): the most precise copy wins.
  const best = new Map<string, { fact: RawFact; decimals: number }>();
  for (const [, taxonomy, name, attributes, text] of xml.matchAll(FACT)) {
    const period = periods.get(attribute(attributes!, "contextRef") ?? "");
    const unit = units.get(attribute(attributes!, "unitRef") ?? "");
    const value = Number(text);
    if (!period || !unit || !Number.isFinite(value)) continue;
    const given = attribute(attributes!, "decimals");
    const decimals = given === "INF" ? Infinity : Number(given ?? -Infinity);
    const fact: RawFact = { concept: `${taxonomy}:${name}`, unit, ...period, value, ...filing };
    const key = `${fact.concept}|${unit}|${period.start ?? ""}|${period.end}`;
    const existing = best.get(key);
    if (!existing || decimals > existing.decimals) best.set(key, { fact, decimals });
  }
  return [...best.values()].map((b) => b.fact);
}
