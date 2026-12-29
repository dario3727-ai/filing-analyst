"use client";

/**
 * Holds a company's page back until everything it needs is ready: numbers,
 * reports, comparisons and intro (decisions 2026-12-27). The load itself is
 * prepare.ts; it starts in the browser, so crawlers, which don't run it,
 * never cause downloads or Claude calls. If a part can't be loaded, the page
 * opens with the rest and says what is missing.
 *
 * While it loads: the company's name, a rolling book above a progress bar,
 * and companies that are ready to look at, in the middle of the window. The
 * load goes on when the visitor opens one of those.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { currentLoads, markSeen, noLoads, startLoad, subscribeToLoads } from "@/lib/prepare/jobs";
import { FIRST_STEPS, type PrepareResult, type Step } from "@/lib/prepare/prepare";
import type { FeaturedCompany } from "@/lib/web/featured";
import { LoadingBook, ProgressBar } from "./loading-book";
import { usePercent } from "./use-percent";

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
  }, [open, ticker, name, router]);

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
  // Said once the load has ended; a new try, after coming back, shows its progress instead.
  const refused = result && !result.opened && load?.state !== "running" ? result : null;
  return (
    // The bar sits just above the middle of the window: 252px is what is above the name, plus half the block.
    <section className="mt-[max(1.5rem,calc(50svh-252px))] flex flex-col items-center gap-3.5 text-center">
      <h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight">{name}</h1>
      {refused ? (
        <p className={`max-w-3xl ${refused.kind === "error" ? "text-red-700" : "text-gray-700"}`}>{refused.message}</p>
      ) : (
        <Loading name={name} steps={load?.steps ?? FIRST_STEPS} running={load?.state === "running"} />
      )}
      {others.length > 0 && <Meanwhile others={others} loading={!refused} />}
    </section>
  );
}

function Loading({ name, steps, running }: { name: string; steps: Step[]; running: boolean }) {
  const percent = usePercent(steps, running);
  return (
    <div className="flex w-full max-w-160 flex-col items-center gap-5 pt-6.75">
      <LoadingBook size="large" />
      <ProgressBar name={name} percent={percent} className="h-2 w-full rounded-full" />
    </div>
  );
}

function Meanwhile({ others, loading }: { others: FeaturedCompany[]; loading: boolean }) {
  return (
    <div className="mt-4 flex flex-col gap-3">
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
