/**
 * Page numbers of a filing. Some reports (HSBC) mark no page breaks in
 * their HTML, so every passage would claim "p. 1". Those are stored as page 1
 * throughout (the column can't be empty), and page 1 is never shown: in a file
 * with real page breaks it is the cover, which no section starts on. Pure.
 */
import type { Block } from "./blocks.ts";

/** Real filings run 300 to 900 words a page; far more means the breaks are missing. */
const MAX_WORDS_PER_PAGE = 3000;

/** The blocks with every page set to 1 when the file has too few page breaks to trust. */
export function withTrustedPages(blocks: Block[]): Block[] {
  const pages = blocks.at(-1)?.page ?? 1;
  if (pages === 1) return blocks;
  const words = blocks.reduce((n, b) => n + b.text.split(" ").length, 0);
  return words / pages <= MAX_WORDS_PER_PAGE ? blocks : blocks.map((b) => ({ ...b, page: 1 }));
}

/** "p. 35", "pp. 36–37", or null when the filing's pages aren't known. */
export function pagesLabel(start: number, end: number): string | null {
  if (end <= 1) return null;
  return start === end ? `p. ${start}` : `pp. ${start}–${end}`;
}
