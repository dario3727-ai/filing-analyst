"use client";

/**
 * Holds a company's page back until everything it needs is ready: numbers,
 * reports, comparisons and intro (decisions 2026-12-27). The load itself is
 * prepare.ts; it starts in the browser, so crawlers, which don't run it,
 * never cause downloads or Claude calls. If a part can't be loaded, the page
 * opens with the rest and says what is missing.
 *
 * While it loads: the company's name, a rolling book above a progress bar,
 * the time left with a way to cancel, and companies that are ready to look at, in the middle of the window. The
 * load goes on when the visitor opens one of those.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { cancelLoad, currentLoads, markSeen, noLoads, startLoad, subscribeToLoads } from "@/lib/prepare/jobs";
import { FIRST_STEPS, type PrepareResult, type Step } from "@/lib/prepare/prepare";
import type { FeaturedCompany } from "@/lib/web/featured";
import { LoadingBook, ProgressBar } from "./loading-book";
import { useProgress } from "./use-progress";

interface Props {
  ticker: string;
  name: string;
  /** Nothing was missing when the server rendered the page. */
  ready: boolean;
  /** Companies whose pages open at once, to look at meanwhile. */
  others: FeaturedCompany[];
  children: ReactNode;
}

export function PrepareCompany({ ticker, name, ready, others, children }: Props) {
  const router = useRouter();
  // Once open it stays open: numbers refreshed in the background never hide what someone is reading.
  const [open, setOpen] = useState(ready);
  const [result, setResult] = useState<PrepareResult | null>(null);
  // Counts up when the visitor continues a load they cancelled, which starts it again.
  const [attempt, setAttempt] = useState(0);
  const [, startTransition] = useTransition();
  const load = useSyncExternalStore(subscribeToLoads, currentLoads, noLoads).find((l) => l.ticker === ticker);

  // Leaving hides this page rather than removing it, and coming back runs this again.
  useEffect(() => {
    if (open) return markSeen(ticker);
    let left = false;
    // Joins the load if it is already running (React also runs effects twice in development).
    void startLoad(ticker, name).then((r) => {
      if (left) return;
      if (!r.opened) {
        setResult(r);
        return markSeen(ticker);
      }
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
  }, [open, ticker, name, router, attempt]);

  if (open) {
    const problems = result?.opened ? result.problems : [];
    return (
      <>
        {problems.length > 0 && (
          <div role="status" className="text-column rounded border border-gray-300 p-4">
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
  // Said once the load has ended; a new try, after coming back, shows its progress instead.
  const refused = result && !result.opened && load?.state !== "running" ? result : null;
  return (
    // The bar sits just above the middle of the window: 252px is what is above the name, plus half the block.
    // The window's height isn't scaled with the page (globals.css), so that part is divided back.
    <section className="mt-[max(1.5rem,calc(50svh/var(--page-scale)-252px))] flex flex-col items-center gap-3.5 text-center">
      <h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight">{name}</h1>
      {refused ? (
        <>
          <p className={`text-column ${refused.kind === "error" ? "text-red-700" : "text-gray-700"}`}>{refused.message}</p>
          {refused.kind === "cancelled" && (
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setAttempt((n) => n + 1);
              }}
              className="min-h-11 rounded-full bg-black px-5 font-medium text-white"
            >
              Continue download
            </button>
          )}
        </>
      ) : (
        <Loading name={name} steps={load?.steps ?? FIRST_STEPS} running={load?.state === "running"} onCancel={() => cancelLoad(ticker)} />
      )}
      {others.length > 0 && <Meanwhile others={others} loading={!refused} />}
    </section>
  );
}

function Loading({ name, steps, running, onCancel }: { name: string; steps: Step[]; running: boolean; onCancel: () => void }) {
  const { percent, left } = useProgress(steps, running);
  return (
    <div className="flex w-full max-w-160 flex-col items-center gap-5 pt-6.75">
      <LoadingBook size="large" />
      <div className="w-full">
        <ProgressBar name={name} percent={percent} className="h-2 w-full rounded-full" />
        <div className="mt-1 flex min-h-11 items-center justify-between text-[15px] text-gray-600">
          <span className="tabular-nums">{left}</span>
          {/* Nothing left to stop once the page is about to open. */}
          {running && (
            <button type="button" onClick={onCancel} aria-label={`Cancel loading ${name}`} className="min-h-11 pl-4 underline-offset-4 hover:text-black hover:underline">
              Cancel
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Meanwhile({ others, loading }: { others: FeaturedCompany[]; loading: boolean }) {
  return (
    <div className={`flex flex-col gap-3 ${loading ? "" : "mt-4"}`}>
      <p className="text-gray-700">{loading ? "Available during download" : "These companies are ready to open:"}</p>
      <ul className="flex flex-wrap justify-center gap-2">
        {others.map((c) => (
          <li key={c.ticker}>
            <Link href={`/company/${c.ticker}`} className="flex min-h-11 items-center rounded-full border border-gray-300 px-4.5 text-[15px] hover:border-gray-500">
              {c.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
