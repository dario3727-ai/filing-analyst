"use client";

/**
 * A bubble tied to the search bar by a line that says what the site does, on the
 * first visit only (lib/web/welcome.ts). Any click or tap closes it, and still
 * does what it would have done, so a company can be opened straight away.
 */
import { useEffect, useSyncExternalStore } from "react";
import { createWelcome } from "@/lib/web/welcome";

const welcome = createWelcome(() => window.localStorage);

export function WelcomeBubble() {
  // Closed on the server, which can't know whether this is a first visit.
  const open = useSyncExternalStore(welcome.subscribe, welcome.isOpen, () => false);

  useEffect(() => {
    if (!open) return;
    welcome.shown();
    const onKey = (e: KeyboardEvent) => {
      // Enter in the search box leaves the page.
      if (e.key === "Escape" || e.key === "Enter") welcome.close();
    };
    document.addEventListener("pointerdown", welcome.close, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", welcome.close, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  if (!open) return null;
  return (
    // Above the name, its line running down past it to the search bar; in a window too short for that, right below the bar.
    <div
      role="note"
      className="absolute bottom-full left-0 z-20 mb-27 w-80 rounded-2xl bg-black px-4.5 py-3.5 text-sm leading-relaxed text-pretty text-white transition-opacity duration-300 starting:opacity-0 [@media(max-height:760px)]:top-full [@media(max-height:760px)]:bottom-auto [@media(max-height:760px)]:mt-5 [@media(max-height:760px)]:mb-0"
    >
      Search any company that files a <span className="whitespace-nowrap">10-K</span> or <span className="whitespace-nowrap">20-F</span> with the
      SEC. Filer shows its key numbers, what changed in its risks, and answers to your questions, all drawn from its annual reports.
      {/* The line is as long as the bubble's margin, and ends in a dot on the bar's edge. */}
      <span
        aria-hidden
        className="absolute top-full left-8 flex h-27 w-0.5 flex-col items-center justify-end bg-black [@media(max-height:760px)]:top-auto [@media(max-height:760px)]:bottom-full [@media(max-height:760px)]:h-5 [@media(max-height:760px)]:justify-start"
      >
        <span className="-my-1 h-2 w-2 shrink-0 rounded-full bg-black" />
      </span>
    </div>
  );
}
