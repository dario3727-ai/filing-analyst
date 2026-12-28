"use client";

/**
 * Holds a company's page back until everything it needs is ready: numbers,
 * reports, comparisons and intro (decisions 2026-12-27). The load itself is
 * prepare.ts; it starts in the browser, so crawlers, which don't run it,
 * never cause downloads or Claude calls. If a part can't be loaded, the page
 * opens with the rest and says what is missing.
 */
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { startLoad, stepsOf, subscribeToLoads } from "@/lib/prepare/jobs";
import { FIRST_STEPS, type PrepareResult, type Step } from "@/lib/prepare/prepare";

interface Props {
  ticker: string;
  name: string;
  /** Nothing was missing when the server rendered the page. */
  ready: boolean;
  children: ReactNode;
}

export function PrepareCompany({ ticker, name, ready, children }: Props) {
  const router = useRouter();
  // Once open it stays open: numbers refreshed in the background never hide what someone is reading.
  const [open, setOpen] = useState(ready);
  const [result, setResult] = useState<PrepareResult | null>(null);
  const [, startTransition] = useTransition();
  const steps = useSyncExternalStore(subscribeToLoads, () => stepsOf(ticker), () => FIRST_STEPS);

  useEffect(() => {
    if (open) return;
    let left = false;
    // Joins the load if it is already running (React also runs effects twice in development).
    void startLoad(ticker).then((r) => {
      if (left) return;
      if (!r.opened) return setResult(r);
      // The finished page appears in one go, after the server has read everything again.
      startTransition(() => {
        router.refresh();
        setResult(r);
        setOpen(true);
      });
    });
    return () => {
      left = true;
    };
  }, [open, ticker, router]);

  if (open) {
    const problems = result?.opened ? result.problems : [];
    return (
      <>
        {problems.length > 0 && (
          <div role="status" className="max-w-3xl rounded border border-gray-300 p-4">
            <p className="font-medium">Not everything could be loaded.</p>
            {problems.map((p) => (
              <p key={p} className="text-gray-700">
                {p}
              </p>
            ))}
          </div>
        )}
        {children}
      </>
    );
  }
  return (
    <section className="flex flex-col gap-3.5">
      <h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight">{name}</h1>
      {result && !result.opened ? (
        <p className={result.kind === "error" ? "text-red-700" : "text-gray-700"}>{result.message}</p>
      ) : (
        <Loading steps={steps} />
      )}
    </section>
  );
}

const MARK: Record<Step["state"], string> = { waiting: "", running: "", done: "✓", skipped: "–" };
const SAYS: Record<Step["state"], string> = { waiting: "waiting", running: "loading", done: "ready", skipped: "not loaded" };

function Loading({ steps }: { steps: Step[] }) {
  return (
    <div className="flex flex-col gap-3.5">
      <p className="text-gray-700">
        Getting everything ready. This takes a minute or two the first time anyone opens a company; after that it opens at once.
      </p>
      <ul role="status" className="flex flex-col gap-2">
        {steps.map((s) => (
          <li key={s.id} className={`flex items-center gap-2.5 ${s.state === "waiting" || s.state === "skipped" ? "text-gray-500" : ""}`}>
            <span className="flex w-4 justify-center" aria-hidden>
              {s.state === "running" ? <span className="inline-block size-3 animate-spin rounded-full border-2 border-gray-300 border-t-gray-700" /> : MARK[s.state]}
            </span>
            {s.label}
            <span className="sr-only">: {SAYS[s.state]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
