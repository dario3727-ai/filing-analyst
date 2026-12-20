"use client";

/**
 * Loads a not-yet-loaded company's numbers as soon as its page opens
 * (decisions 2026-12-18), then refreshes the page so the server renders the
 * full report. Started in the browser, so search-engine crawlers, which don't
 * run it, never trigger loads. If someone else's load of the same company is
 * already running, it asks again every few seconds.
 */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { LoadOutcome } from "@/lib/ingest/web-load";

/** Wait between asks while another load of the company runs; at most MAX_WAITS asks. */
const WAIT_MS = 3000;
const MAX_WAITS = 20;

/** "info": an answer about the company (a fund, a foreign filer), not something that went wrong. */
type View = { kind: "loading" } | { kind: "error" | "info"; message: string };

export function LoadCompany({ ticker, name }: { ticker: string; name: string }) {
  const router = useRouter();
  const [view, setView] = useState<View>({ kind: "loading" });
  const started = useRef(false);

  useEffect(() => {
    // React runs effects twice in development; one load is enough.
    if (started.current) return;
    started.current = true;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function ask(waits: number) {
      let outcome: LoadOutcome;
      try {
        const response = await fetch(`/api/companies/${encodeURIComponent(ticker)}/load`, { method: "POST" });
        outcome = (await response.json()) as LoadOutcome;
      } catch {
        outcome = { status: "failed", message: "Couldn't reach the server. Check your connection and reload." };
      }
      if (cancelled) return;
      if (outcome.status === "loaded" || outcome.status === "refreshed") router.refresh();
      else if (outcome.status === "loading" && waits < MAX_WAITS) timer = setTimeout(() => void ask(waits + 1), WAIT_MS);
      else if (outcome.status === "loading") setView({ kind: "error", message: "This is taking longer than usual. Reload the page to check again." });
      else if (outcome.status === "not_found") setView({ kind: "error", message: "The SEC doesn't list this ticker." });
      else setView({ kind: outcome.status === "no_data" ? "info" : "error", message: outcome.message });
    }

    void ask(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      started.current = false;
    };
  }, [ticker, router]);

  if (view.kind === "error") return <p className="text-red-700">{view.message}</p>;
  if (view.kind === "info") return <p className="text-gray-700">{view.message}</p>;
  return (
    <p className="flex items-center gap-2" role="status">
      <span className="inline-block size-3 animate-spin rounded-full border-2 border-gray-300 border-t-gray-700" aria-hidden />
      Loading {name}&apos;s numbers from the SEC… This takes a few seconds the first time anyone opens it.
    </p>
  );
}

/**
 * On a loaded company's page whose numbers are a week old or more: asks the
 * server once to refresh them from the SEC (decisions 2026-12-19). The stored
 * numbers stay on screen meanwhile; if they changed, the page re-renders.
 * Refusals (loading off, caps reached) and failures are silent: the stored
 * numbers are still correct as of their date.
 */
export function RefreshNumbers({ ticker }: { ticker: string }) {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    let cancelled = false;
    void fetch(`/api/companies/${encodeURIComponent(ticker)}/load`, { method: "POST" })
      .then((response) => response.json() as Promise<LoadOutcome>)
      .catch(() => null)
      .then((outcome) => {
        if (cancelled) return;
        setChecking(false);
        if (outcome?.status === "refreshed") router.refresh();
      });
    return () => {
      cancelled = true;
      started.current = false;
    };
  }, [ticker, router]);

  return checking ? <span className="text-gray-500"> · checking the SEC for newer numbers…</span> : null;
}
