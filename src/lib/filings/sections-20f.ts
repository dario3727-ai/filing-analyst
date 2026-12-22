/**
 * Finds the sections of a 20-F, the annual report of most foreign companies
 * (phase 3, step 3; designed from 13 real filings, docs/decisions.md).
 *
 *   20-F item                      stored as
 *   4   Information on the Company 1   (Business)
 *   3.D Risk Factors               1A
 *   5   Operating and Financial Review 7 (MD&A)
 *   11  Market Risk                7A
 *   18  Financial Statements       8
 *
 * What differs from a 10-K, besides the numbers:
 *  - Some print the item's name atop every page (Novo Nordisk, AstraZeneca),
 *    so the FIRST heading after the table of contents counts, not the last,
 *    and its repeats are dropped from the text.
 *  - Risk factors are part D of Item 3, under their own caption.
 *  - Item 18 often only says "see page F-1"; the statements then come after
 *    Item 19, and are added to it.
 *  - Shell, ASML, Diageo and BHP publish their annual report with only a table
 *    saying which pages answer which item. No section is found in those.
 */
import type { Block } from "./blocks.ts";
import type { ParseResult, Section, TargetItem } from "./sections.ts";

/** Items that start or end a section, in the order they appear. */
const ORDER = ["3", "4", "4A", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19"] as const;
const SOURCES: readonly { item: TargetItem; from: string }[] = [
  { item: "1", from: "4" },
  { item: "1A", from: "3" },
  { item: "7", from: "5" },
  { item: "7A", from: "11" },
  { item: "8", from: "18" },
];

const MAX_HEADING_CHARS = 250;
const HEADING = /^(?:part\s+[ivx]+\s*[,.:–—-]?\s*)?item\s*(\d{1,2}(?:\s?[A-K])?)\b\s*[.:–—-]?\s*(.*)$/i;
const RISK_CAPTION = /^(?:(?:item\s*)?3\s*[.:]?\s*)?(?:\(?d\s*[.):]?\s*[-–—]?\s*)?risk factors(?:\s*\(continued\))?\.?$/i;
/** Where the statements start when they follow Item 19. */
const STATEMENTS_CAPTION = /^(?:index to (?:the )?(?:consolidated )?financial statements|reports? of independent registered|consolidated (?:statements?|balance sheets?|income statements?)\b)/i;
/** A contents list has all its items within this many words; in the body they are tens of thousands apart. */
const CONTENTS_MAX_WORDS = 3000;
/** Printing leftovers inside a section: "- 16 -", "PART II", a "continued" under a page header. */
const LEFTOVER = /^(?:-\s*\d{1,3}\s*-|part\s+[ivx]+|\(?continued\)?)$/i;
/** Shorter than this, an item probably only points to another document. */
const POINTER_MAX_WORDS = 300;
/** Item 3 without a risk caption is used whole only when it is long enough to hold the risks. */
const RISKS_MIN_WORDS = 1000;

const words = (blocks: readonly Block[]) => blocks.reduce((n, b) => n + (b.text === "" ? 0 : b.text.split(" ").length), 0);

interface Heading {
  item: string;
  index: number;
  rest: string;
}

function candidates(blocks: readonly Block[]): Heading[] {
  return blocks.flatMap((block, index) => {
    const m = block.text.length <= MAX_HEADING_CHARS ? HEADING.exec(block.text) : null;
    if (!m) return [];
    const rest = m[2]!.trim();
    // The cover's tick boxes: "Item 17 ☐ Item 18 ☐".
    if (/\bitem\s*\d/i.test(rest)) return [];
    return [{ item: m[1]!.replace(/\s/g, "").toUpperCase(), index, rest }];
  });
}

/** The block after the last contents list: an Item 19 line with an Item 4 line shortly before it. */
function bodyStart(blocks: readonly Block[], headings: readonly Heading[]): number {
  let start = 0;
  for (const last of headings.filter((h) => h.item === "19")) {
    const listed = headings.some((h) => h.item === "4" && h.index < last.index && words(blocks.slice(h.index, last.index)) < CONTENTS_MAX_WORDS);
    if (listed) start = last.index + 1;
  }
  return start;
}

export function sectionsFrom20F(blocks: readonly Block[]): ParseResult {
  const all = candidates(blocks);
  const found = new Map<string, Heading>();
  let after = bodyStart(blocks, all) - 1;
  for (const item of ORDER) {
    const heading = all.find((h) => h.item === item && h.index > after);
    if (!heading) continue;
    found.set(item, heading);
    after = heading.index;
  }
  const ordered = [...found.values()];
  const endOf = (h: Heading) => ordered.find((o) => o.index > h.index)?.index ?? blocks.length;

  const sections: Section[] = [];
  const missing: TargetItem[] = [];
  const warnings: string[] = [];
  for (const { item, from } of SOURCES) {
    const heading = found.get(from);
    if (!heading) {
      missing.push(item);
      continue;
    }
    let start = heading.index;
    const end = endOf(heading);
    let extra: Block[] = [];
    let title = heading.rest;

    if (item === "1A") {
      const caption = blocks.findIndex((b, i) => i >= start && i < end && RISK_CAPTION.test(b.text));
      if (caption === -1 && words(blocks.slice(start, end)) < RISKS_MIN_WORDS) {
        missing.push(item);
        continue;
      }
      if (caption !== -1) start = caption;
      title = "Risk Factors";
    }
    if (item === "8") {
      const exhibits = found.get("19")?.index ?? start;
      const statements = blocks.findIndex((b, i) => i > exhibits && b.text.length <= MAX_HEADING_CHARS && STATEMENTS_CAPTION.test(b.text));
      const after = statements === -1 ? [] : blocks.slice(statements);
      if (words(after) > words(blocks.slice(start + 1, end))) extra = after;
    }

    const isNoise = (b: Block) => {
      if (LEFTOVER.test(b.text)) return true;
      if (item === "1A" && RISK_CAPTION.test(b.text)) return true;
      const m = b.text.length <= MAX_HEADING_CHARS ? HEADING.exec(b.text) : null;
      return m?.[1] === from;
    };
    const body = [...blocks.slice(start + 1, end), ...extra].filter((b) => !isNoise(b));
    const wordCount = words(body);
    if (wordCount < POINTER_MAX_WORDS && item !== "7A") {
      warnings.push(`Item ${from} has only ${wordCount} words; it may point to another document`);
    }
    sections.push({
      item,
      title: title.replace(/[.:]\s*$/, ""),
      pageStart: blocks[start]!.page,
      pageEnd: body.at(-1)?.page ?? blocks[start]!.page,
      wordCount,
      blocks: body,
    });
  }

  return { sections, missing, warnings, totalBlocks: blocks.length, totalPages: blocks.at(-1)?.page ?? 0 };
}
