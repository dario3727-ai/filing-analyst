"use client";

/**
 * Replaces an intro written from an earlier annual report when a newer one
 * is out (decisions 2026-12-23): asks the server once, then refreshes the
 * page. The old intro stays on screen meanwhile, and if this fails nothing
 * is said. A company without any intro gets its first one before the page
 * opens (prepare-company.tsx). Started in the browser, so crawlers, which
 * don't run it, never cost a Claude call.
 */
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import type { IntroOutcome } from "@/lib/intro/web-intro-load";

export function WriteIntro({ ticker }: { ticker: string }) {
  const router = useRouter();
  const started = useRef(false);

  useEffect(() => {
    // React runs effects twice in development; one request is enough.
    if (started.current) return;
    started.current = true;
    let cancelled = false;
    void fetch(`/api/companies/${encodeURIComponent(ticker)}/intro`, { method: "POST" })
      .then((response) => response.json() as Promise<IntroOutcome>)
      .catch(() => null)
      .then((outcome) => {
        if (!cancelled && outcome?.status === "done") router.refresh();
      });
    return () => {
      cancelled = true;
      started.current = false;
    };
  }, [ticker, router]);

  return null;
}
