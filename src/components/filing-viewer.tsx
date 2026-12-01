"use client";

/**
 * Full-screen viewer for the original 10-K (decisions 2026-11-30). Loads
 * GET /api/filing in a locked-down frame (no scripts run inside it), then,
 * from this page, finds the cited passage's opening words in the filing's
 * text, highlights them and scrolls there. If the spot can't be pinpointed
 * (some table rows, passages across a page break) it says so and shows the
 * filing from the top.
 */
import { useEffect, useRef, useState } from "react";
import { locate, snippetFor } from "@/lib/web/find-in-text";

interface Props {
  passageId: number;
  /** The cited passage's text, used to find it in the filing. */
  passageText: string;
  title: string;
  secUrl: string | null;
  onClose: () => void;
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
    mark.setAttribute("style", "background:#fde047;outline:2px solid #facc15");
    range.surroundContents(mark);
    first ??= mark;
  }
  return first;
}

export function FilingViewer({ passageId, passageText, title, secUrl, onClose }: Props) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function onLoad() {
    const doc = frame.current?.contentDocument;
    if (!doc?.body) {
      setStatus("error");
      return;
    }
    try {
      const mark = highlight(doc, passageText);
      if (mark) {
        mark.scrollIntoView({ block: "center" });
        setStatus("found");
      } else setStatus("not_found");
    } catch {
      setStatus("not_found");
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Full 10-K" className="fixed inset-0 z-50 flex flex-col bg-white">
      <div className="flex items-start justify-between gap-2 border-b border-gray-300 p-3 text-xs">
        <div>
          <p className="font-semibold">{title}</p>
          <p className="text-gray-600">
            {status === "loading" && "Loading the full 10-K (a few MB)…"}
            {status === "found" && "The cited passage is highlighted in yellow."}
            {status === "not_found" && "Couldn't pinpoint the cited passage in the original layout; showing the filing from the top."}
            {status === "error" && "Couldn't load the filing."}
          </p>
          {secUrl && (
            <a href={secUrl} target="_blank" rel="noopener noreferrer" className="underline">
              Open on sec.gov
            </a>
          )}
        </div>
        <button type="button" onClick={onClose} className="rounded border border-gray-400 px-3 py-1">
          Back to the answer
        </button>
      </div>
      <iframe
        ref={frame}
        title={title}
        src={`/api/filing?passage=${passageId}`}
        // Same origin so this page can highlight inside it; no allow-scripts, so the filing itself can't run anything.
        sandbox="allow-same-origin"
        onLoad={onLoad}
        className="w-full flex-1"
      />
    </div>
  );
}
