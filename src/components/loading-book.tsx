/**
 * Filer's one loading animation (decisions 2026-12-28): the site's own book
 * icon rolling over on the spot, wherever something loads. Large (the size
 * of the book button) above a progress bar; small (the size of the source
 * books) beside a few words. Still for people who ask their device for less
 * motion. The motion is lib/web/book-tumble.ts.
 */
import type { ReactNode } from "react";
import { TUMBLE_SECONDS, tumbleKeyframes } from "@/lib/web/book-tumble";

/** The closed book, in a 24-unit icon: also on the button that opens the report panel. */
export const CLOSED_BOOK_PATH = "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20";

const STYLES = `${tumbleKeyframes("book-tumble")}
.book-tumble{animation:book-tumble ${TUMBLE_SECONDS}s linear infinite}
@media (prefers-reduced-motion:reduce){.book-tumble{animation:none}}`;

export function LoadingBook({ size = "small" }: { size?: "small" | "large" }) {
  const px = size === "large" ? 22 : 14;
  return (
    <>
      {/* React puts this in the page once, however many books there are. */}
      <style href="book-tumble" precedence="default">
        {STYLES}
      </style>
      <svg
        viewBox="0 0 24 24"
        width={px}
        height={px}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="book-tumble shrink-0 overflow-visible text-black"
      >
        <path d={CLOSED_BOOK_PATH} />
      </svg>
    </>
  );
}

/** The small book with what is being waited for. */
export function LoadingLine({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LoadingBook />
      <span>{children}</span>
    </span>
  );
}

/** How far a company's load is. The part still to come is light grey; no outline and no number. */
export function ProgressBar({ name, percent, className }: { name: string; percent: number; className: string }) {
  return (
    <div role="progressbar" aria-label={`Loading ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className={`overflow-hidden bg-gray-200 ${className}`}>
      <div className="h-full rounded-[inherit] bg-black transition-[width] duration-500 ease-out motion-reduce:transition-none" style={{ width: `${percent}%` }} />
    </div>
  );
}
