/**
 * Width of the citation side panel, which the reader can drag (decisions
 * 2026-11-30). Pure helpers so the limits are tested without a browser.
 */

/** Default width in CSS pixels (Tailwind's 30rem). */
export const DEFAULT_PANEL_WIDTH = 480;
/** Narrowest panel: still readable for a 10-K paragraph. */
export const MIN_PANEL_WIDTH = 320;
/** Room always left for the answer on the page beside the panel. */
export const MIN_PAGE_WIDTH = 360;
/** How far one arrow-key press moves the edge. */
export const PANEL_KEY_STEP = 32;
/** Where the reader's chosen width is remembered in this browser. */
export const PANEL_WIDTH_STORAGE_KEY = "filer.sourcePanelWidth";

/**
 * Keeps a requested width between the minimum and what leaves the page its
 * minimum. On a viewport too narrow for both, the minimum panel wins.
 * Non-finite requests fall back to the default.
 */
export function clampPanelWidth(requested: number, viewportWidth: number): number {
  const width = Number.isFinite(requested) ? requested : DEFAULT_PANEL_WIDTH;
  const max = Math.max(MIN_PANEL_WIDTH, viewportWidth - MIN_PAGE_WIDTH);
  return Math.round(Math.min(max, Math.max(MIN_PANEL_WIDTH, width)));
}

/** The panel's width while dragging its left edge: from the pointer to the viewport's right edge. */
export function widthFromPointer(clientX: number, viewportWidth: number): number {
  return clampPanelWidth(viewportWidth - clientX, viewportWidth);
}

/** Reads a stored width; anything missing or malformed gives the default. */
export function parseStoredWidth(value: string | null): number {
  if (value === null || !/^\d+$/.test(value)) return DEFAULT_PANEL_WIDTH;
  return Number(value);
}
