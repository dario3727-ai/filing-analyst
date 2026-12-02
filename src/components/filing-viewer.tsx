"use client";

/**
 * The original 10-K, shown inside the citation side panel (decisions
 * 2026-11-30). Loads GET /api/filing in a locked-down frame (no scripts run
 * inside it); the filing's text wraps to the panel's width. Then, from this
 * page, finds the cited passage's opening words in the filing's text,
 * highlights them and scrolls there. If the spot can't be pinpointed (some
 * table rows, passages across a page break) it says so and shows the filing
 * from the top.
 *
 * Instant opening (decisions 2026-12-02): the panel mounts this, hidden, as
 * soon as a 10-K source opens, so the filing is already loaded when "View in
 * the full 10-K" is pressed, and it stays loaded while hidden. Hidden means
 * covered by the section view at full size, not display:none or invisible:
 * browsers skip laying out hidden frames, and laying out a long filing is
 * what took over a second when it was shown. Another
 * citation from the same filing just moves the highlight; no reload.
 */
import { useEffect, useRef, useState } from "react";
import { filingViewUrl } from "@/lib/web/filing-html";
import { locate, snippetFor } from "@/lib/web/find-in-text";

interface Props {
  filingId: number;
  /** The cited passage's text, used to find it in the filing. */
  passageText: string;
  title: string;
  /** False while the panel shows the parsed section; the filing keeps loading in the background. */
  visible: boolean;
}

type Status = "loading" | "found" | "not_found" | "error";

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

/** Scrolls only inside the filing's frame (scrollIntoView could also move the page around the panel). */
function centerInFrame(mark: HTMLElement) {
  const win = mark.ownerDocument.defaultView;
  if (!win) return;
  win.scrollTo({ top: Math.max(0, mark.getBoundingClientRect().top + win.scrollY - win.innerHeight / 2) });
}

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

export function FilingViewer({ filingId, passageText, title, visible }: Props) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const markRef = useRef<HTMLElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<Status>("loading");

  // Once the filing is in, and whenever the cited passage changes, (re)place the highlight.
  useEffect(() => {
    if (!loaded) return;
    const doc = frame.current?.contentDocument;
    let next: Status = "error";
    if (doc?.body) {
      try {
        clearHighlights(doc);
        markRef.current = highlight(doc, passageText);
        if (markRef.current) centerInFrame(markRef.current);
      } catch {
        markRef.current = null;
      }
      next = markRef.current ? "found" : "not_found";
    }
    // The frame's document is outside React: the result is only known after changing it here, so it's
    // reported back as state. One update per load or citation change, never a loop.
    setStatus(next);
  }, [loaded, passageText]);

  // Back to the cited passage each time the filing is shown, in case it was scrolled away earlier.
  useEffect(() => {
    if (visible && markRef.current) centerInFrame(markRef.current);
  }, [visible]);

  return (
    // While covered, `inert` keeps it out of reach of the keyboard and screen readers.
    <div className="flex min-h-0 flex-1 flex-col" inert={!visible}>
      <p className="border-b border-gray-200 px-3 py-1 text-xs text-gray-600">
        {status === "loading" && "Loading the full 10-K (a few MB)…"}
        {status === "found" && "The cited passage is highlighted in yellow."}
        {status === "not_found" && "Couldn't pinpoint the cited passage in the original layout; showing the filing from the top."}
        {status === "error" && "Couldn't load the filing."}
      </p>
      <iframe
        ref={frame}
        title={title}
        src={filingViewUrl(filingId)}
        // Same origin so this page can highlight inside it; no allow-scripts, so the filing itself can't run anything.
        sandbox="allow-same-origin"
        onLoad={() => setLoaded(true)}
        className="w-full flex-1"
      />
    </div>
  );
}
