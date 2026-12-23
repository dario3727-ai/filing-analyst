"use client";

/**
 * Asks the server for a company's intro when its newest annual report has
 * none (decisions 2026-12-23), then refreshes the page, which shows it. The
 * numbers are already on screen meanwhile. Started in the browser, so
 * crawlers, which don't run it, never cost a Claude call.
 */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { IntroOutcome } from "@/lib/intro/web-intro-load";

/** Wait between asks while another visitor's request writes it; at most MAX_WAITS asks. */
const WAIT_MS = 3000;
const MAX_WAITS = 15;

export function WriteIntro({ ticker, report, quiet }: { ticker: string; report: string; quiet: boolean }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [writing, setWriting] = useState(true);
  const started = useRef(false);

  useEffect(() => {
    // React runs effects twice in development; one request is enough.
    if (started.current) return;
    started.current = true;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function ask(waits: number) {
      let outcome: IntroOutcome;
      try {
        const response = await fetch(`/api/companies/${encodeURIComponent(ticker)}/intro`, { method: "POST" });
        outcome = (await response.json()) as IntroOutcome;
      } catch {
        outcome = { status: "failed", message: "Couldn't reach the server for the introduction." };
      }
      if (cancelled) return;
      if (outcome.status === "done") router.refresh();
      else if (outcome.status === "busy" && waits < MAX_WAITS) timer = setTimeout(() => void ask(waits + 1), WAIT_MS);
      else {
        setWriting(false);
        // Switched off: nothing went wrong and nothing to say.
        if (outcome.status !== "disabled" && outcome.status !== "busy") setMessage(outcome.message);
      }
    }

    void ask(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      started.current = false;
    };
  }, [ticker, router]);

  // An intro from an earlier report is on screen: replace it without a word.
  if (quiet) return null;
  if (message) return <p className="text-sm text-gray-500">{message}</p>;
  if (!writing) return null;
  return (
    <p className="flex items-center gap-2 text-sm text-gray-500" role="status">
      <span className="inline-block size-3 animate-spin rounded-full border-2 border-gray-300 border-t-gray-700" aria-hidden />
      Writing a short introduction from the {report}…
    </p>
  );
}
