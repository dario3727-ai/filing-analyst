"use client";

/**
 * The site-wide report panel (decisions 2026-12-02). A book button in the top
 * right corner of a company's page opens a side panel with that company's
 * original 10-K; the button turns into an open book while the panel is open.
 * Citations in Ask the filings and the filings table open it too.
 *
 * - The panel belongs to the company page being viewed (decisions 2026-12-22):
 *   there is no button without a company, and moving to another company (or
 *   the landing page) closes the panel and lets go of its 10-K.
 * - The book button opens the company's 10-K last open, at the spot it was
 *   left; if that was another company's, this one's latest downloaded 10-K.
 * - A year picker in the header switches between the company's downloaded
 *   10-Ks.
 * - Zoom buttons in the header change the report's text size; it still wraps.
 * - Which 10-K, its highlighted passage and the scroll spot of recently read
 *   10-Ks are saved in this browser (panel-memory.ts), so they survive
 *   reloads. Closing only slides the panel away: the 10-K stays loaded, so
 *   reopening is instant and nothing moves.
 * - It lives in the root layout, so changing tabs or years keeps it as it is.
 */
import { CLOSED_BOOK_PATH, LoadingLine } from "./loading-book";
import { itemNumber } from "@/lib/filings/items";
import { pagesLabel } from "@/lib/filings/pages";
import { usePathname } from "next/navigation";
import {
  createContext,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useContext,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { AskSource } from "@/lib/qa/ask";
import { isXbrl, sourceLabel } from "@/lib/web/citation";
import { displayName } from "@/lib/web/company-name";
import { companyInPath, filingLabel, type FilingChoices } from "@/lib/web/filing-choices";
import { PANEL_MEMORY_KEY, parsePanelMemory, scrollFor, withOpen, withScroll, type PanelMemory } from "@/lib/web/panel-memory";
import {
  clampPanelWidth,
  DEFAULT_PANEL_WIDTH,
  MIN_PANEL_WIDTH,
  PANEL_KEY_STEP,
  PANEL_WIDTH_STORAGE_KEY,
  parseStoredWidth,
  widthFromPointer,
} from "@/lib/web/panel-width";
import { DEFAULT_ZOOM, PANEL_ZOOM_STORAGE_KEY, parseStoredZoom, stepZoom } from "@/lib/web/panel-zoom";
import type { SectionView } from "@/lib/web/section";
import { FilingViewer } from "./filing-viewer";

interface FilingPanelApi {
  isOpen: boolean;
  /** The citation the panel is showing, if it was opened from one. */
  activeCitation: AskSource | null;
  showCitation(source: AskSource): void;
  openFiling(filingId: number, ticker: string): void;
  /** Opens a 10-K at a passage that isn't an Ask citation (a risk factor), highlighted. */
  openPassage(filingId: number, ticker: string, passageText: string): void;
  /** The passage highlighted when the panel was opened with `openPassage`, else null. */
  activePassage: string | null;
  /** The address names no company Filer knows: no report button (NoCompany, on the "not found" page). */
  noCompany(): void;
  /** Slides the panel away; what it shows stays loaded. */
  close(): void;
}

const PanelContext = createContext<FilingPanelApi | null>(null);

export function useFilingPanel(): FilingPanelApi {
  const api = useContext(PanelContext);
  if (!api) throw new Error("useFilingPanel must be used inside FilingPanelProvider");
  return api;
}

/** On the "not found" page: hides the report button. After ViewedCompany's layout effect, which goes by the address alone. */
export function NoCompany() {
  const { noCompany } = useFilingPanel();
  const latest = useRef(noCompany);
  useEffect(() => latest.current(), []);
  return null;
}

/** The 10-K in the frame. `initialScroll` is used once, when that 10-K first loads. */
interface Doc {
  filingId: number;
  ticker: string;
  passageText: string | null;
  initialScroll: number | null;
}

// Storage can be blocked (private windows); then nothing is remembered and everything still works.
function readMemory(): PanelMemory | null {
  try {
    return parsePanelMemory(window.localStorage.getItem(PANEL_MEMORY_KEY));
  } catch {
    return null;
  }
}
function writeMemory(update: (m: PanelMemory | null) => PanelMemory | null) {
  try {
    const next = update(readMemory());
    if (next) window.localStorage.setItem(PANEL_MEMORY_KEY, JSON.stringify(next));
  } catch {
    // Not remembered; nothing else depends on it.
  }
}

async function fetchChoices(ticker: string): Promise<FilingChoices | null> {
  try {
    const res = await fetch(`/api/filings?ticker=${encodeURIComponent(ticker)}`);
    return res.ok ? ((await res.json()) as FilingChoices) : null;
  } catch {
    return null;
  }
}

function ClosedBookIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={CLOSED_BOOK_PATH} />
    </svg>
  );
}
function OpenBookIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z" />
      <path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" />
    </svg>
  );
}

const subscribeToNothing = () => () => {};

/** The panel's width on wider screens: the dragged width, kept between 320px and leaving the page 360px. */
const PANEL_WIDTH_CSS = "max(320px,min(var(--panel-w),calc(100vw - 360px)))";

/** Reports which company's page is open, whenever that changes. */
function ViewedCompany({ onChange }: { onChange: (ticker: string | null) => void }) {
  const ticker = companyInPath(usePathname());
  // Before the browser paints, so the panel of the company just left is never seen on the next page.
  useLayoutEffect(() => onChange(ticker), [ticker, onChange]);
  return null;
}

export function FilingPanelProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [citation, setCitation] = useState<AskSource | null>(null);
  const [section, setSection] = useState<SectionView | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [choices, setChoices] = useState<FilingChoices | null>(null);
  // False on the server and during hydration, true once running in the browser.
  const hydrated = useSyncExternalStore(subscribeToNothing, () => true, () => false);
  // The company page being viewed, read from the address (/company/TGT) so it's known at once, even
  // before the page's data loads; used for "open its latest 10-K".
  const [currentTicker, setCurrentTicker] = useState<string | null>(null);
  // The passage asked for last: a slower answer for an earlier click is ignored.
  const requestedRef = useRef<number | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);

  // Another company, or none: put the panel away, so it never shows a report from a different company's page.
  const viewCompany = useCallback((ticker: string | null) => {
    setCurrentTicker(ticker);
    setOpen(false);
    setDoc(null);
    setCitation(null);
    setSection(null);
    setNote(null);
  }, []);
  // An answer still on its way for the company just left is ignored.
  const tickerRef = useRef(currentTicker);
  useEffect(() => {
    tickerRef.current = currentTicker;
    requestedRef.current = null;
  }, [currentTicker]);

  const [panelWidth, setPanelWidth] = useState(() => {
    if (typeof window === "undefined") return DEFAULT_PANEL_WIDTH;
    try {
      return clampPanelWidth(parseStoredWidth(window.localStorage.getItem(PANEL_WIDTH_STORAGE_KEY)), window.innerWidth);
    } catch {
      return DEFAULT_PANEL_WIDTH;
    }
  });
  const [zoom, setZoom] = useState(() => {
    if (typeof window === "undefined") return DEFAULT_ZOOM;
    try {
      return parseStoredZoom(window.localStorage.getItem(PANEL_ZOOM_STORAGE_KEY));
    } catch {
      return DEFAULT_ZOOM;
    }
  });
  function changeZoom(next: number) {
    setZoom(next);
    try {
      window.localStorage.setItem(PANEL_ZOOM_STORAGE_KEY, String(next));
    } catch {
      // Not remembered; nothing else depends on it.
    }
  }
  // State drives the styling; the ref answers "is a drag on?" at once, before React re-renders.
  const [resizing, setResizing] = useState(false);
  const draggingRef = useRef(false);

  // The year picker lists the 10-Ks of the company whose 10-K is open.
  const docTicker = doc?.ticker ?? null;
  useEffect(() => {
    if (!docTicker) return;
    let cancelled = false;
    void fetchChoices(docTicker).then((c) => {
      if (!cancelled && c) setChoices(c);
    });
    return () => {
      cancelled = true;
    };
  }, [docTicker]);

  // Opens a 10-K, with a passage highlighted or (null) at the spot it was last read.
  const showFiling = useCallback((filingId: number, ticker: string, passageText: string | null) => {
    requestedRef.current = null;
    setCitation(null);
    setSection(null);
    setNote(null);
    setOpen(true);
    setDoc((d) =>
      d?.filingId === filingId
        ? { ...d, passageText }
        : { filingId, ticker, passageText, initialScroll: passageText ? null : scrollFor(readMemory(), filingId) },
    );
    writeMemory((m) => withOpen(m, filingId, ticker, passageText));
  }, []);
  const openFiling = useCallback((filingId: number, ticker: string) => showFiling(filingId, ticker, null), [showFiling]);
  const openPassage = useCallback((filingId: number, ticker: string, passageText: string) => showFiling(filingId, ticker, passageText), [showFiling]);

  const showCitation = useCallback(
    (source: AskSource) => {
      setCitation(source);
      setOpen(true);
      setNote(null);
      // A reported XBRL figure is shown as is; nothing to fetch.
      if (isXbrl(source)) return;
      // Same section already loaded: just move the highlight.
      if (section?.passages.some((p) => p.id === source.passageId)) {
        const { id: filingId } = section.filing;
        const { ticker } = section.company;
        setDoc((d) =>
          d?.filingId === filingId ? { ...d, passageText: source.citedText } : { filingId, ticker, passageText: source.citedText, initialScroll: null },
        );
        writeMemory((m) => withOpen(m, filingId, ticker, source.citedText));
        return;
      }
      setSection(null);
      requestedRef.current = source.passageId;
      void (async () => {
        try {
          const res = await fetch(`/api/section?passage=${source.passageId}`);
          const body = (await res.json()) as SectionView | { error: string };
          if (requestedRef.current !== source.passageId) return;
          if (!res.ok || "error" in body) {
            setNote("error" in body ? body.error : `Request failed (${res.status}).`);
            return;
          }
          setSection(body);
          setDoc((d) =>
            d?.filingId === body.filing.id
              ? { ...d, passageText: source.citedText }
              : { filingId: body.filing.id, ticker: body.company.ticker, passageText: source.citedText, initialScroll: null },
          );
          writeMemory((m) => withOpen(m, body.filing.id, body.company.ticker, source.citedText));
        } catch {
          if (requestedRef.current === source.passageId) setNote("Couldn't load this source.");
        }
      })();
    },
    [section],
  );

  async function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    if (!currentTicker) return;
    setOpen(true);
    // Whatever was open before is still loaded: just slide it back in.
    if (doc || citation) return;
    const memory = readMemory();
    if (memory && memory.ticker === currentTicker) {
      setDoc({ filingId: memory.filingId, ticker: memory.ticker, passageText: memory.passageText, initialScroll: scrollFor(memory, memory.filingId) });
      return;
    }
    setNote(null);
    const c = await fetchChoices(currentTicker);
    if (tickerRef.current !== currentTicker) return;
    const latest = c?.filings[0];
    if (c && latest) {
      setChoices(c);
      openFiling(latest.id, c.ticker);
    } else setNote("No annual report has been downloaded for this company yet.");
  }

  const onScroll = useCallback((filingId: number, y: number) => {
    writeMemory((m) => (m ? withScroll(m, filingId, y) : m));
  }, []);

  // The wheel over the panel never scrolls the page behind it: over the header, or while the 10-K is still
  // loading, it scrolls the 10-K. (Over a loaded 10-K the frame gets the wheel itself.) Added by hand because
  // React's own wheel listeners can't stop the page from scrolling.
  useEffect(() => {
    const aside = asideRef.current;
    if (!hydrated || !aside) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // zooming
      const message = e.target instanceof Element ? e.target.closest("[data-panel-message]") : null;
      if (message && message.scrollHeight > message.clientHeight) return;
      e.preventDefault();
      const lines = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
      if (!message) aside.querySelector("iframe")?.contentWindow?.scrollBy({ top: e.deltaY * lines, left: e.deltaX * lines });
    };
    aside.addEventListener("wheel", onWheel, { passive: false });
    return () => aside.removeEventListener("wheel", onWheel);
  }, [hydrated]);

  // While the panel is open on a wider screen, the page makes room for it so
  // the text wraps beside the panel instead of hiding under it.
  useEffect(() => {
    if (!open) return;
    const wide = window.matchMedia("(min-width: 640px)");
    const apply = () => {
      document.body.style.paddingRight = wide.matches ? `${clampPanelWidth(panelWidth, window.innerWidth)}px` : "";
    };
    apply();
    wide.addEventListener("change", apply);
    window.addEventListener("resize", apply);
    return () => {
      wide.removeEventListener("change", apply);
      window.removeEventListener("resize", apply);
      document.body.style.paddingRight = "";
    };
  }, [open, panelWidth]);

  // The page slides over in step with the panel, except while dragging (it would lag behind the handle)
  // or when the reader prefers less motion.
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.body.style.transition = resizing || reduce ? "" : "padding-right 200ms ease-out";
  }, [resizing]);

  // Remember the width once a drag ends.
  useEffect(() => {
    if (resizing) return;
    try {
      window.localStorage.setItem(PANEL_WIDTH_STORAGE_KEY, String(panelWidth));
    } catch {
      // Not remembered; nothing else depends on it.
    }
  }, [panelWidth, resizing]);

  function startResize(e: PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    setResizing(true);
  }
  function moveResize(e: PointerEvent<HTMLDivElement>) {
    if (draggingRef.current) setPanelWidth(widthFromPointer(e.clientX, window.innerWidth));
  }
  function endResize(e: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setResizing(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  }
  function resizeByKey(e: KeyboardEvent<HTMLDivElement>) {
    // The handle is the panel's left edge: left widens, right narrows.
    const step = e.key === "ArrowLeft" ? PANEL_KEY_STEP : e.key === "ArrowRight" ? -PANEL_KEY_STEP : 0;
    if (!step) return;
    e.preventDefault();
    setPanelWidth((w) => clampPanelWidth(w + step, window.innerWidth));
  }

  const api = useMemo<FilingPanelApi>(
    () => ({
      isOpen: open,
      activeCitation: citation,
      showCitation,
      openFiling,
      openPassage,
      activePassage: citation ? null : (doc?.passageText ?? null),
      noCompany: () => viewCompany(null),
      close: () => setOpen(false),
    }),
    [open, citation, showCitation, openFiling, openPassage, viewCompany, doc?.passageText],
  );

  const xbrl = citation !== null && isXbrl(citation);
  const picker = doc && choices?.ticker === doc.ticker && choices.filings.length > 0 ? choices : null;
  // While a citation's details load, the 10-K is covered (so a different filing never shows under the new
  // header) unless it's already the right one: then it stays in view and scrolls to the passage.
  const likelyFilingId = citation && picker ? picker.filings.find((f) => f.fiscalYear === citation.fiscalYear)?.id : undefined;
  const waitingForSource = citation !== null && !xbrl && !section && likelyFilingId !== doc?.filingId;
  const covered = xbrl || waitingForSource || note !== null || !doc;
  const openChoice = picker?.filings.find((f) => f.id === doc?.filingId);
  const title = citation
    ? `Source ${citation.n}: ${xbrl ? sourceLabel(citation) : section ? `${displayName(section.company.name, section.company.ticker)} FY${section.filing.fiscalYear} ${section.filing.form}` : sourceLabel(citation)}`
    : picker && openChoice
      ? filingLabel(displayName(picker.companyName, picker.ticker), openChoice)
      : "Annual report";
  const frameTitle = picker && openChoice ? `${filingLabel(picker.companyName, openChoice)}, full filing` : "Full annual report";
  const panelStyle = { "--panel-w": `${panelWidth}px` } as CSSProperties;

  return (
    <PanelContext.Provider value={api}>
      {/* Alone in its Suspense, so the page around it doesn't wait for the address (Next's build requires it). */}
      <Suspense fallback={null}>
        <ViewedCompany onChange={viewCompany} />
      </Suspense>
      {children}

      {/* Only on a company's page. Not on the server: it doesn't always know the address yet. */}
      {hydrated && currentTicker && (
        <button
          type="button"
          onClick={() => void toggle()}
          aria-expanded={open}
          aria-controls="filing-panel"
          aria-label={open ? "Close the report panel" : "Open the report panel"}
          title={open ? "Close the report panel" : "Open an annual report"}
          // Positioned beside the panel only while it's open: the server always draws it closed and can't
          // see this browser's saved width, so a width-based style on first render wouldn't match.
          style={open ? { ...panelStyle, right: `calc(${PANEL_WIDTH_CSS} + 16px)` } : undefined}
          // Phones: the open panel is full width, so its × closes it and this button steps aside.
          className={`fixed top-4 right-4 z-40 h-12 w-12 transition-[right] duration-200 ease-out motion-reduce:transition-none items-center justify-center rounded-full border border-gray-300 bg-white text-black shadow-md hover:border-gray-500 ${open ? "hidden sm:flex" : "flex"}`}
        >
          {open ? <OpenBookIcon /> : <ClosedBookIcon />}
        </button>
      )}

      {/* Rendered once the page is running in the browser, closed, so opening can slide it in; closing slides
          it away and the 10-K stays loaded. Not on the server: it can't know this browser's saved width. */}
      {hydrated && (
        <aside
          ref={asideRef}
          id="filing-panel"
          aria-label="Report panel"
          inert={!open}
          style={panelStyle}
          // Phones: full width. Wider: the dragged width. While dragging, the 10-K frame ignores the pointer so it can't swallow the drag.
          className={`fixed inset-y-0 right-0 z-30 flex w-full flex-col border-l border-gray-300 bg-white transition-transform duration-200 ease-out motion-reduce:transition-none sm:w-[max(320px,min(var(--panel-w),calc(100vw-360px)))] ${open ? "translate-x-0 shadow-lg" : "translate-x-full"} ${resizing ? "select-none [&_iframe]:pointer-events-none" : ""}`}
        >
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize the report panel"
            aria-valuenow={panelWidth}
            aria-valuemin={MIN_PANEL_WIDTH}
            tabIndex={0}
            title="Drag to resize (double-click to reset)"
            onPointerDown={startResize}
            onPointerMove={moveResize}
            onPointerUp={endResize}
            onPointerCancel={endResize}
            onKeyDown={resizeByKey}
            onDoubleClick={() => setPanelWidth(clampPanelWidth(DEFAULT_PANEL_WIDTH, window.innerWidth))}
            // Hidden while closed: it sticks out past the panel, so its edge would show on the page.
            className={`group absolute inset-y-0 -left-2 z-10 hidden w-4 cursor-col-resize touch-none sm:block ${open ? "" : "invisible"}`}
          >
            <span className="absolute top-1/2 left-1/2 h-12 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-300 group-hover:bg-gray-500 group-focus-visible:bg-gray-500" />
          </div>
          <div className="flex items-start justify-between gap-2 border-b border-gray-200 p-3">
            <div className="flex min-w-0 flex-col gap-1 text-xs">
              <p className="font-semibold">{title}</p>
              {citation && section && !xbrl && (
                <p>
                  Item {itemNumber(section.section.item, section.filing.form)}: {section.section.title}
                  {section.section.pageEnd > 1 && ` (${pagesLabel(section.section.pageStart, section.section.pageEnd)})`}
                </p>
              )}
              {picker && (
                <label className="flex items-center gap-2">
                  <span className="text-gray-600">Year</span>
                  <select
                    className="rounded border border-gray-300 px-1 py-0.5"
                    value={openChoice ? String(openChoice.id) : ""}
                    onChange={(e) => openFiling(Number(e.target.value), picker.ticker)}
                  >
                    {!openChoice && <option value="">Choose…</option>}
                    {picker.filings.map((f) => (
                      <option key={f.id} value={f.id}>
                        FY{f.fiscalYear} {f.form}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {doc && !covered && (
                <div role="group" aria-label="Text size" className="flex items-center rounded border border-gray-300 text-xs">
                  <button
                    type="button"
                    onClick={() => changeZoom(stepZoom(zoom, -1))}
                    disabled={stepZoom(zoom, -1) === zoom}
                    aria-label="Smaller text"
                    title="Smaller text"
                    className="h-7 w-7 text-base leading-none hover:bg-gray-100 disabled:text-gray-300"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={() => changeZoom(DEFAULT_ZOOM)}
                    aria-label={`Text size ${zoom}%, reset to 100%`}
                    title="Reset to 100%"
                    className="h-7 w-11 tabular-nums hover:bg-gray-100"
                  >
                    {zoom}%
                  </button>
                  <button
                    type="button"
                    onClick={() => changeZoom(stepZoom(zoom, 1))}
                    disabled={stepZoom(zoom, 1) === zoom}
                    aria-label="Larger text"
                    title="Larger text"
                    className="h-7 w-7 text-base leading-none hover:bg-gray-100 disabled:text-gray-300"
                  >
                    +
                  </button>
                </div>
              )}
              <button type="button" onClick={() => setOpen(false)} aria-label="Close the report panel" className="px-2 text-lg leading-none">
                ×
              </button>
            </div>
          </div>
          {/* The body: the 10-K fills it; an XBRL figure, a loading note or a message sits on top. */}
          <div className="relative flex min-h-0 flex-1 flex-col">
            {doc && (
              // Keyed by filing: another citation from the same 10-K only moves the highlight.
              <FilingViewer
                key={doc.filingId}
                filingId={doc.filingId}
                passageText={doc.passageText}
                initialScroll={doc.initialScroll}
                title={frameTitle}
                visible={!covered}
                zoom={zoom}
                onScroll={onScroll}
              />
            )}
            {covered && (
              <div data-panel-message="" className="absolute inset-0 overflow-y-auto overscroll-contain bg-white p-3 text-sm leading-6">
                {xbrl && citation ? (
                  <div className="rounded bg-yellow-100 p-2 outline outline-yellow-300">
                    <p className="whitespace-pre-wrap">{citation.citedText}</p>
                    <p className="mt-2 text-xs text-gray-600">
                      From the company&apos;s XBRL financial data: the tagged figures it files with its annual report, the same numbers as the financial
                      statements. Stored in financial_facts and shown in Key financials.
                    </p>
                  </div>
                ) : (
                  <p className="text-gray-500">{note ?? <LoadingLine>Loading the report…</LoadingLine>}</p>
                )}
              </div>
            )}
          </div>
        </aside>
      )}
    </PanelContext.Provider>
  );
}

/** A link-styled button that opens one 10-K in the panel (used in the filings table). */
export function OpenFilingButton({ filingId, ticker, children }: { filingId: number; ticker: string; children: ReactNode }) {
  const { openFiling } = useFilingPanel();
  return (
    <button type="button" className="text-left underline" onClick={() => openFiling(filingId, ticker)}>
      {children}
    </button>
  );
}

/** The small book drawn on citation and risk-factor buttons: closed, or open while its passage is showing. */
export function SmallBookIcon({ open = false }: { open?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      {open ? (
        <>
          <path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z" />
          <path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" />
        </>
      ) : (
        <>
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14z" />
          <path d="M6.5 17A2.5 2.5 0 0 0 4 19.5 2.5 2.5 0 0 0 6.5 22H20v-5" />
        </>
      )}
    </svg>
  );
}

/**
 * A book button that opens a 10-K at a passage, highlighted (used for each risk factor in What changed).
 * While its passage is showing it's an open book, and clicking it again closes the panel.
 */
export function OpenPassageButton({ filingId, ticker, passageText, label }: { filingId: number; ticker: string; passageText: string; label: string }) {
  const { openPassage, isOpen, activePassage, close } = useFilingPanel();
  const active = isOpen && activePassage === passageText;
  return (
    <button
      type="button"
      title={active ? "Close the report panel" : label}
      aria-label={label}
      aria-pressed={active}
      onClick={() => (active ? close() : openPassage(filingId, ticker, passageText))}
      className={`mr-1 inline-flex items-center rounded border px-1 py-0.5 align-middle ${active ? "border-black bg-black text-white" : "border-gray-300 text-gray-700 hover:border-gray-500"}`}
    >
      <SmallBookIcon open={active} />
    </button>
  );
}
