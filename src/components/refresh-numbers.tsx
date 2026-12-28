"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { LoadOutcome } from "@/lib/ingest/web-load";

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
