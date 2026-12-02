/**
 * What the site-wide 10-K panel remembers in this browser (decisions
 * 2026-12-02): the 10-K last open, the passage highlighted in it (if it was
 * opened from a citation) and how far down each recently read 10-K was
 * scrolled. Saved in localStorage, so it survives reloads. Pure: the panel
 * does the reading and writing, wrapped in try/catch.
 */

export const PANEL_MEMORY_KEY = "filer.filingPanel";
/** Scroll spots kept; the oldest is dropped beyond this. */
export const MAX_REMEMBERED_SCROLLS = 20;

export interface PanelMemory {
  filingId: number;
  ticker: string;
  /** The cited passage highlighted in that 10-K, or null when it was opened from the book button or year picker. */
  passageText: string | null;
  /** [filing id, scroll position in px], most recent last. */
  scroll: [number, number][];
}

const isId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
const isScroll = (v: unknown): v is number => Number.isFinite(v) && (v as number) >= 0;

/** Reads a saved value; anything malformed (edited by hand, an older format) counts as nothing saved. */
export function parsePanelMemory(raw: string | null): PanelMemory | null {
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (!isId(v.filingId) || typeof v.ticker !== "string" || !/^[A-Z][A-Z0-9.-]{0,9}$/.test(v.ticker)) return null;
  const passageText = typeof v.passageText === "string" && v.passageText !== "" ? v.passageText : null;
  const scroll = Array.isArray(v.scroll)
    ? v.scroll
        .filter((e): e is [number, number] => Array.isArray(e) && e.length === 2 && isId(e[0]) && isScroll(e[1]))
        .slice(-MAX_REMEMBERED_SCROLLS)
    : [];
  return { filingId: v.filingId, ticker: v.ticker, passageText, scroll };
}

/** The saved scroll position for a 10-K, or null if it hasn't been read here. */
export function scrollFor(memory: PanelMemory | null, filingId: number): number | null {
  return memory?.scroll.find(([id]) => id === filingId)?.[1] ?? null;
}

/** Records a scroll position, moving that 10-K to most recent and dropping the oldest beyond the limit. */
export function withScroll(memory: PanelMemory, filingId: number, y: number): PanelMemory {
  const rest = memory.scroll.filter(([id]) => id !== filingId);
  return { ...memory, scroll: [...rest, [filingId, Math.max(0, Math.round(y))] as [number, number]].slice(-MAX_REMEMBERED_SCROLLS) };
}

/** Records which 10-K is open (and its highlighted passage), keeping the saved scroll spots. */
export function withOpen(memory: PanelMemory | null, filingId: number, ticker: string, passageText: string | null): PanelMemory {
  return { filingId, ticker, passageText, scroll: memory?.scroll ?? [] };
}
