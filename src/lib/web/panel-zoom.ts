/**
 * Text size of the report in the side panel (decisions 2026-12-23): fixed
 * steps, remembered in this browser. Pure: the panel does the storage.
 */
export const PANEL_ZOOM_STORAGE_KEY = "filer.filingZoom";
export const DEFAULT_ZOOM = 100;
/** Percent. */
export const ZOOM_LEVELS = [70, 80, 90, 100, 110, 125, 150, 175, 200] as const;

/** A saved zoom, or 100% when nothing usable is saved. */
export function parseStoredZoom(raw: string | null): number {
  const value = Number(raw);
  return ZOOM_LEVELS.some((level) => level === value) ? value : DEFAULT_ZOOM;
}

/** The next level up (1) or down (-1); the same one at either end. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const next = direction === 1 ? ZOOM_LEVELS.find((level) => level > zoom) : ZOOM_LEVELS.findLast((level) => level < zoom);
  return next ?? zoom;
}
