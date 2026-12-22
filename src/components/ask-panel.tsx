"use client";

/**
 * Ask the filings: a question box for the company and years on the page,
 * and the answer with a book button after each cited part (decisions
 * 2026-11-24). A book button opens the site-wide report panel at the cited
 * passage (filing-panel.tsx, decisions 2026-12-02); while that passage is
 * showing the book is open, and clicking it again closes the panel.
 * Talks only to our own route POST /api/ask; the panel does the rest.
 */
import { useState } from "react";
import type { AskResponse } from "@/lib/qa/ask";
import { sourceLabel } from "@/lib/web/citation";
import { splitBold } from "@/lib/web/inline";
import { SmallBookIcon as BookIcon, useFilingPanel } from "./filing-panel";

interface Props {
  ticker: string;
  companyName: string;
  /** What the searched reports are called: "10-K", "20-F" or "annual report". */
  report: string;
  fromYear: number;
  toYear: number;
  passageCount: number;
}

const STATUS_NOTE: Record<AskResponse["status"], string | null> = {
  answered: null,
  partly_answered: "Partly answered: the filing covers only part of this question.",
  not_answered: "Not answered: the filings don't contain this.",
  declined: "This question was declined. Try rephrasing it.",
  truncated: "The answer was cut off before it finished.",
};

function Rich({ text }: { text: string }) {
  return (
    <>
      {splitBold(text).map((run, i) => (run.bold ? <strong key={i}>{run.text}</strong> : <span key={i}>{run.text}</span>))}
    </>
  );
}

export function AskPanel({ ticker, companyName, report, fromYear, toYear, passageCount }: Props) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AskResponse | null>(null);
  const [asked, setAsked] = useState("");
  const panel = useFilingPanel();

  async function ask() {
    const q = question.trim();
    if (q === "" || loading) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticker, question: q, fromYear, toYear }),
      });
      const body = (await res.json()) as AskResponse | { error: string };
      if (!res.ok || "error" in body) setError("error" in body ? body.error : `Request failed (${res.status}).`);
      else {
        setResult(body);
        setAsked(q);
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  const sourceByN = new Map(result?.sources.map((s) => [s.n, s]) ?? []);
  const unverified = result?.numbers.figures.filter((f) => f.status === "unverified") ?? [];

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <input
          type="text"
          aria-label={`Ask a question about ${companyName}'s ${report}s`}
          placeholder={`Ask about ${companyName}'s ${report}s, e.g. "Why did gross margin change?"`}
          maxLength={1000}
          className="flex-1 rounded border border-gray-300 px-3 py-2 outline-none focus:border-gray-500"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button type="submit" disabled={loading || question.trim() === ""} className="rounded border border-gray-400 px-4 py-2 disabled:opacity-50">
          {loading ? "Asking…" : "Ask"}
        </button>
      </form>
      <p className="text-xs text-gray-500">
        Searches the {passageCount.toLocaleString("en-US")} passages from fiscal {fromYear === toYear ? fromYear : `${fromYear}–${toYear}`}. Answers
        use only the filings, cite each claim, and check every figure against XBRL.
      </p>

      {loading && <p className="text-sm text-gray-600">Searching the filings and writing a cited answer (usually 5–15 seconds)…</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}

      {result && (
        <div className="flex flex-col gap-3 border-t border-gray-200 pt-3">
          <p className="text-sm font-semibold">{asked}</p>
          {STATUS_NOTE[result.status] && <p className="text-sm text-amber-800">{STATUS_NOTE[result.status]}</p>}

          <div className="text-sm leading-6 whitespace-pre-wrap">
            {result.segments.map((seg, i) => (
              <span key={i}>
                <Rich text={seg.text} />
                {seg.sources.map((n) => {
                  const s = sourceByN.get(n);
                  if (!s) return null;
                  const active = panel.isOpen && panel.activeCitation?.passageId === s.passageId;
                  return (
                    <button
                      key={n}
                      type="button"
                      title={active ? "Close the report panel" : `Source ${n}: ${sourceLabel(s)}`}
                      aria-label={`Open source ${n}: ${sourceLabel(s)}`}
                      aria-pressed={active}
                      onClick={() => (active ? panel.close() : panel.showCitation(s))}
                      className={`mx-0.5 inline-flex items-center gap-0.5 rounded border px-1 align-baseline text-xs ${active ? "border-black bg-black text-white" : "border-gray-300 text-gray-700 hover:border-gray-500"}`}
                    >
                      <BookIcon open={active} />
                      {n}
                    </button>
                  );
                })}
              </span>
            ))}
          </div>

          {result.sources.length > 0 && (
            <div className="text-xs">
              <p className="font-semibold">Sources</p>
              <ol className="flex flex-col gap-1">
                {result.sources.map((s) => {
                  const active = panel.isOpen && panel.activeCitation?.passageId === s.passageId;
                  return (
                  <li key={s.n}>
                    <button
                      type="button"
                      aria-pressed={active}
                      title={active ? "Close the report panel" : undefined}
                      onClick={() => (active ? panel.close() : panel.showCitation(s))}
                      className={`inline-flex items-center gap-1 text-left underline ${active ? "font-semibold" : ""}`}
                    >
                      <BookIcon open={active} />
                      {s.n}. {sourceLabel(s)}
                    </button>
                  </li>
                  );
                })}
              </ol>
            </div>
          )}

          <p className="text-xs text-gray-600">
            Numbers: {result.numbers.total} found · {result.numbers.xbrl} match XBRL · {result.numbers.passage} quoted from the filing ·{" "}
            <span className={result.numbers.unverified > 0 ? "font-semibold text-red-700" : undefined}>{result.numbers.unverified} unverified</span>
            {unverified.length > 0 && <> ({unverified.map((f) => f.raw).join(", ")})</>}
          </p>
          <p className="text-xs text-gray-400">
            {result.model}
            {result.cached ? " · reused an earlier answer to the same question" : ""} · answer #{result.answerId}
          </p>
        </div>
      )}
    </div>
  );
}
