/**
 * Finds the standard 10-K items in a filing's text blocks.
 *
 * How (designed from the seven test-set filings, docs/decisions.md):
 *  - A heading candidate is a SHORT block (≤ 250 characters) that STARTS
 *    with "Item N" (optionally after "Part II,"). Cross-references like
 *    "see Item 1A. Risk Factors" sit inside long paragraphs, so they never
 *    qualify.
 *  - Every filing lists Items 1–16 twice: the table of contents, then the
 *    body. The LAST candidate for each item is the real heading.
 *  - A section runs from its heading to the next detected item heading
 *    (any item, so tiny ones like 1B "None" still end the one before).
 *  - If a heading is bare ("ITEM 1."), the next short block is its title.
 *  - Running page headers are not headings (decisions 2026-12-20): Microsoft
 *    prints "Item 1A" atop every Risk Factors page, so the last "Item 1A"
 *    was page 28's header. A candidate whose exact text appears 3 or more
 *    times is skipped (a table of contents and the body make 2).
 *  - Item 7 kept elsewhere in the file (decisions 2026-12-20): Deere's and
 *    Imperial Oil's Item 7 only says "see the caption 'Management's
 *    Discussion and Analysis'". When Item 7 is that short, the section is
 *    read from that caption (after the last numbered item, and not a
 *    contents line ending in a page number) to the next major caption.
 */
import { decodeFiling, htmlToBlocks, type Block } from "./blocks.ts";
import { withTrustedPages } from "./pages.ts";
import { sectionsFrom20F } from "./sections-20f.ts";

/** Items we extract: Business, Risk Factors, MD&A, Market Risk, Financial Statements. */
export const TARGET_ITEMS = ["1", "1A", "7", "7A", "8"] as const;
export type TargetItem = (typeof TARGET_ITEMS)[number];

export interface Section {
  item: TargetItem;
  title: string;
  pageStart: number;
  pageEnd: number;
  wordCount: number;
  /** The section's blocks after the heading (and its title line, if separate). */
  blocks: Block[];
}

export interface ParseResult {
  sections: Section[];
  /** Target items not found. */
  missing: TargetItem[];
  warnings: string[];
  totalBlocks: number;
  totalPages: number;
}

const MAX_HEADING_CHARS = 250;
const MAX_TITLE_CHARS = 150;
const ITEM_HEADING = /^(?:part\s+[ivx]+\s*[,.:–—-]?\s*)?item\s*(\d{1,2}[a-c]?)\b\s*[.:–—-]?\s*(.*)$/i;
/** Same text this often → a running page header, not a heading. */
const RUNNING_HEADER_REPEATS = 3;
/** An Item 7 shorter than this may only point to its text elsewhere in the file. */
const POINTER_MAX_WORDS = 300;
const MDA_CAPTION = /^management['’]s discussion and analysis\b/i;
/** Contents lines end with a page number: "Management's discussion and analysis ... 50". */
const ENDS_WITH_PAGE = /\s\d{1,3}$/;
/** Captions that end a moved MD&A: market risk, the statements, the auditor's report. */
const AFTER_MDA =
  /^(?:market risks?\b|quantitative and qualitative disclosures?\b|management['’]s report on internal control|report of independent registered|consolidated (?:statements?|balance sheets?)\b|statements? of consolidated\b|financial statements\b)/i;

/** Sort key: "1" < "1A" < "1B" < "2" ... < "16". */
function itemOrder(item: string): number {
  const m = /^(\d{1,2})([A-C]?)$/.exec(item);
  if (!m) return Number.POSITIVE_INFINITY;
  return Number(m[1]) * 10 + (m[2] ? m[2].charCodeAt(0) - 64 : 0);
}

const words = (text: string) => (text === "" ? 0 : text.split(" ").length);

interface Heading {
  item: string;
  index: number;
  rest: string;
}

export function findHeadings(blocks: readonly Block[]): Map<string, Heading> {
  const last = new Map<string, Heading>();
  const key = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
  const repeats = new Map<string, number>();
  for (const block of blocks) {
    if (block.text.length <= MAX_HEADING_CHARS && ITEM_HEADING.test(block.text)) repeats.set(key(block.text), (repeats.get(key(block.text)) ?? 0) + 1);
  }
  blocks.forEach((block, index) => {
    if (block.text.length > MAX_HEADING_CHARS) return;
    if ((repeats.get(key(block.text)) ?? 0) >= RUNNING_HEADER_REPEATS) return;
    const m = ITEM_HEADING.exec(block.text);
    if (!m?.[1]) return;
    const item = m[1].toUpperCase();
    if (!Number.isFinite(itemOrder(item)) || Number(item.replace(/[A-C]/, "")) > 16) return;
    last.set(item, { item, index, rest: (m[2] ?? "").trim() });
  });
  return last;
}

export function sectionsFromBlocks(blocks: readonly Block[]): ParseResult {
  const headings = findHeadings(blocks);
  const ordered = [...headings.values()].sort((a, b) => a.index - b.index);
  const warnings: string[] = [];

  // Body headings should run in item order; a break means something was misread.
  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1];
    const cur = ordered[i];
    if (prev && cur && itemOrder(cur.item) < itemOrder(prev.item)) {
      warnings.push(`Item ${cur.item} heading appears after Item ${prev.item}; sections may be misplaced`);
    }
  }

  const sections: Section[] = [];
  const missing: TargetItem[] = [];
  for (const item of TARGET_ITEMS) {
    const heading = headings.get(item);
    if (!heading) {
      missing.push(item);
      continue;
    }
    const next = ordered.find((h) => h.index > heading.index);
    const end = next ? next.index : blocks.length;

    let bodyStart = heading.index + 1;
    let title = heading.rest;
    if (title === "") {
      const titleBlock = blocks[heading.index + 1];
      if (titleBlock && titleBlock.text.length <= MAX_TITLE_CHARS && heading.index + 1 < end) {
        title = titleBlock.text;
        bodyStart++;
      }
    }

    let body = blocks.slice(bodyStart, end);
    let headingBlock = blocks[heading.index];
    if (item === "7" && body.reduce((n, b) => n + words(b.text), 0) < POINTER_MAX_WORDS) {
      const moved = movedMda(blocks, ordered.at(-1)?.index ?? 0);
      if (moved) {
        body = moved.body;
        headingBlock = moved.caption;
        warnings.push(`Item 7 points elsewhere; read from the "${moved.caption.text.slice(0, 60)}" caption on page ${moved.caption.page}`);
      }
    }
    if (body.length === 0) warnings.push(`Item ${item} has a heading but no text`);
    sections.push({
      item,
      title: title.replace(/[.:]\s*$/, ""),
      pageStart: headingBlock?.page ?? 0,
      pageEnd: body.at(-1)?.page ?? headingBlock?.page ?? 0,
      wordCount: body.reduce((n, b) => n + words(b.text), 0),
      blocks: body,
    });
  }

  return {
    sections,
    missing,
    warnings,
    totalBlocks: blocks.length,
    totalPages: blocks.at(-1)?.page ?? 0,
  };
}

/** The MD&A placed after the numbered items, or null when there's no such caption. */
function movedMda(blocks: readonly Block[], afterIndex: number): { caption: Block; body: Block[] } | null {
  const short = (b: Block) => b.text.length <= MAX_TITLE_CHARS;
  const start = blocks.findIndex((b, i) => i > afterIndex && short(b) && MDA_CAPTION.test(b.text) && !ENDS_WITH_PAGE.test(b.text));
  if (start === -1) return null;
  const stop = blocks.findIndex((b, i) => i > start && short(b) && AFTER_MDA.test(b.text) && !ENDS_WITH_PAGE.test(b.text));
  return { caption: blocks[start]!, body: blocks.slice(start + 1, stop === -1 ? blocks.length : stop) };
}

/** Raw annual report bytes → sections, read by the rules of its form (10-K or 20-F). */
export function parseFiling(bytes: Uint8Array, form = "10-K"): ParseResult {
  const blocks = withTrustedPages(htmlToBlocks(decodeFiling(bytes)));
  return form.startsWith("20-F") ? sectionsFrom20F(blocks) : sectionsFromBlocks(blocks);
}
