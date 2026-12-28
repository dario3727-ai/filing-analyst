"use client";

/**
 * An original 10-K inside the site-wide panel (decisions 2026-11-30,
 * 2026-12-02). Loads GET /api/filing in a locked-down frame (no scripts run
 * inside it); the filing's text wraps to the panel's width (reflow.ts does this
 * for reports laid out as fixed printed pages). When opened from
 * a citation it finds the passage's opening words in the filing's text from
 * this page, highlights them and scrolls there; if the spot can't be
 * pinpointed (some table rows, passages across a page break) it says so.
 *
 * - Another citation from the same filing just moves the highlight; no reload.
 *   While the 10-K is showing, it scrolls there quickly (scroll-motion.ts)
 *   instead of jumping, so the reader sees where the citation took them. The
 *   first placement after loading, and a remembered spot, are instant.
 * - `initialScroll` puts a 10-K back where it was last read; scrolling is
 *   reported (`onScroll`, at most every 300 ms) so the panel can remember it.
 * - While covered (an XBRL source, a loading note) it stays loaded and laid
 *   out underneath, not display:none or invisible: browsers skip laying out
 *   hidden frames, and laying out a long filing took over a second when it
 *   reappeared.
 */
import { LoadingLine } from "./loading-book";
import { useEffect, useRef, useState } from "react";
import { filingViewUrl } from "@/lib/web/filing-html";
import { locate, snippetFor } from "@/lib/web/find-in-text";
import { flowToWidth } from "@/lib/web/reflow";
import { scrollDuration, scrollPositionAt } from "@/lib/web/scroll-motion";

interface Props {
  filingId: number;
  /** The cited passage's text, to find and highlight; null when the 10-K was opened without a citation. */
  passageText: string | null;
  /** Where to scroll when this 10-K first loads (where it was last read); null to go to the passage or the top. */
  initialScroll: number | null;
  title: string;
  /** False while covered; the filing stays loaded underneath. */
  visible: boolean;
  /** Text size in percent. */
  zoom: number;
  onScroll?: (filingId: number, y: number) => void;
}

type Status = "loading" | "found" | "not_found" | "plain" | "error";

/** Visible text nodes of the filing, skipping the hidden XBRL header and other display:none parts. */
function textNodes(doc: Document): Text[] {
  const nodes: Text[] = [];
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const parent = n.parentElement;
    if (!parent || parent.closest('[style*="display:none"], [style*="display: none"], script, style')) continue;
    nodes.push(n as Text);
  }
  return nodes;
}

/** Marks our highlights so clearing them never touches the filing's own <mark>s. */
const MARK_ATTR = "data-filer-highlight";

/** Removes earlier highlights, putting their text back as it was. */
function clearHighlights(doc: Document) {
  for (const mark of Array.from(doc.querySelectorAll(`mark[${MARK_ATTR}]`))) {
    const parent = mark.parentNode;
    if (!parent) continue;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
  }
}

/** The frame scroll position that centers the highlight (scrolling only inside the frame, never the page). */
function centeredTop(mark: HTMLElement, win: Window): number {
  return Math.max(0, mark.getBoundingClientRect().top + win.scrollY - win.innerHeight / 2);
}

/**
 * Animates the frame's scroll to `to`, frame by frame. Returns a function that stops it. Stops on its own
 * if the reader scrolls with the wheel or a finger, so it never fights them.
 */
function animateScroll(win: Window, to: number): () => void {
  const from = win.scrollY;
  const duration = scrollDuration(to - from);
  const started = performance.now();
  let frameId = 0;
  const stop = () => {
    cancelAnimationFrame(frameId);
    win.removeEventListener("wheel", stop);
    win.removeEventListener("touchstart", stop);
  };
  const step = (now: number) => {
    const elapsed = now - started;
    win.scrollTo({ top: scrollPositionAt(from, to, elapsed, duration) });
    if (elapsed < duration) frameId = requestAnimationFrame(step);
    else stop();
  };
  win.addEventListener("wheel", stop, { passive: true });
  win.addEventListener("touchstart", stop, { passive: true });
  frameId = requestAnimationFrame(step);
  return stop;
}

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Wraps the matched text in <mark>s (one per text node it spans) and returns the first. */
function highlight(doc: Document, passageText: string): HTMLElement | null {
  const nodes = textNodes(doc);
  const hit = locate(
    nodes.map((n) => n.data),
    snippetFor(passageText),
  );
  if (!hit) return null;
  let first: HTMLElement | null = null;
  for (let i = hit.start.node; i <= hit.end.node; i++) {
    const node = nodes[i]!;
    const start = i === hit.start.node ? hit.start.offset : 0;
    const end = i === hit.end.node ? Math.min(hit.end.offset, node.data.length) : node.data.length;
    if (end <= start) continue;
    const range = doc.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    const mark = doc.createElement("mark");
    mark.setAttribute(MARK_ATTR, "");
    mark.setAttribute("style", "background:#fde047;outline:2px solid #facc15");
    range.surroundContents(mark);
    first ??= mark;
  }
  return first;
}

const MESSAGE: Record<Status, string | null> = {
  loading: "Loading the full report (a few MB)…",
  found: "The passage is highlighted in yellow.",
  not_found: "Couldn't pinpoint the passage in the original layout.",
  plain: null,
  error: "Couldn't load the filing.",
};

export function FilingViewer({ filingId, passageText, initialScroll, title, visible, zoom, onScroll }: Props) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  // Read once: this component is keyed by filing, so it's the spot for this 10-K's first load.
  const pendingScroll = useRef(initialScroll);
  // Whether the 10-K has been placed once since loading (later citations animate), and if it's on screen.
  const placedRef = useRef(false);
  const visibleRef = useRef(visible);
  const stopAnimation = useRef<(() => void) | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<Status>("loading");

  // Kept in a ref so a change of cover alone doesn't re-run the highlight (declared first: effects run in order).
  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  // Stop any scroll animation when this 10-K goes away.
  useEffect(() => () => stopAnimation.current?.(), []);

  // Text size. CSS zoom lays the filing out again, so its text still wraps to the panel. What was at the top
  // of the panel stays there. Declared before the highlight, which has to measure the zoomed layout.
  useEffect(() => {
    const doc = frame.current?.contentDocument;
    const win = doc?.defaultView;
    if (!loaded || !doc?.body || !win) return;
    stopAnimation.current?.();
    const reading = placedRef.current ? doc.elementFromPoint(doc.documentElement.clientWidth / 2, 20) : null;
    const before = reading?.getBoundingClientRect();
    doc.body.style.setProperty("zoom", String(zoom / 100));
    if (reading && before) {
      // Keep the same line of a tall element at the top, not just its first one.
      const after = reading.getBoundingClientRect();
      const part = before.height > 0 ? Math.min(1, Math.max(0, (20 - before.top) / before.height)) : 0;
      win.scrollBy({ top: after.top + part * after.height - 20 });
    }
  }, [loaded, zoom]);

  // Once the filing is in, and whenever the cited passage changes, (re)place the highlight and scroll.
  useEffect(() => {
    if (!loaded) return;
    const doc = frame.current?.contentDocument;
    let next: Status = "error";
    if (doc?.body) {
      let mark: HTMLElement | null = null;
      try {
        clearHighlights(doc);
        if (passageText) mark = highlight(doc, passageText);
      } catch {
        mark = null;
      }
      const restore = pendingScroll.current;
      pendingScroll.current = null;
      const win = doc.defaultView;
      stopAnimation.current?.();
      stopAnimation.current = null;
      if (win && restore !== null) win.scrollTo({ top: restore });
      else if (win && mark) {
        const to = centeredTop(mark, win);
        // Quick scroll when the reader is looking at this 10-K already; otherwise just be there.
        if (placedRef.current && visibleRef.current && !prefersReducedMotion()) stopAnimation.current = animateScroll(win, to);
        else win.scrollTo({ top: to });
      }
      placedRef.current = true;
      next = !passageText ? "plain" : mark ? "found" : "not_found";
    }
    // The frame's document is outside React: the result is only known after changing it here, so it's
    // reported back as state. One update per load or citation change, never a loop.
    setStatus(next);
  }, [loaded, passageText]);

  // Report where the reader is, so the panel can bring them back here later.
  useEffect(() => {
    const win = frame.current?.contentWindow;
    if (!loaded || !win || !onScroll) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const report = () => {
      clearTimeout(timer);
      timer = setTimeout(() => onScroll(filingId, win.scrollY), 300);
    };
    win.addEventListener("scroll", report, { passive: true });
    return () => {
      clearTimeout(timer);
      win.removeEventListener("scroll", report);
    };
  }, [loaded, onScroll, filingId]);

  const message = MESSAGE[status];
  return (
    // While covered, `inert` keeps it out of reach of the keyboard and screen readers.
    <div className="flex min-h-0 flex-1 flex-col" inert={!visible}>
      {message && <p className="border-b border-gray-200 px-3 py-1 text-xs text-gray-600">{status === "loading" ? <LoadingLine>{message}</LoadingLine> : message}</p>}
      <iframe
        ref={frame}
        title={title}
        src={filingViewUrl(filingId)}
        // Same origin so this page can highlight inside it; no allow-scripts, so the filing itself can't run anything.
        sandbox="allow-same-origin"
        onLoad={() => {
          const doc = frame.current?.contentDocument;
          if (doc?.body) {
            try {
              flowToWidth(doc);
            } catch {
              // The report still reads in its original layout.
            }
          }
          setLoaded(true);
        }}
        // Until it's in, it can't scroll, so the wheel would move the page behind it; the panel handles the wheel instead.
        className={`w-full flex-1 ${loaded ? "" : "pointer-events-none"}`}
      />
    </div>
  );
}
