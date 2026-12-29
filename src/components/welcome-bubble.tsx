"use client";

/**
 * A speech bubble from the name "Filer" that says what the site does, on the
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
    // Above the name; in a window too short for that, below it, over the search box.
    <div
      role="note"
      className="absolute bottom-full left-1/2 z-20 mb-4 w-[min(25rem,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl bg-black px-5 py-4 text-center text-[15px] leading-relaxed text-white transition-opacity duration-300 starting:opacity-0 [@media(max-height:740px)]:top-full [@media(max-height:740px)]:bottom-auto [@media(max-height:740px)]:mt-4 [@media(max-height:740px)]:mb-0"
    >
      Filer reads companies&apos; annual reports for you. Search a company to see its key numbers, what changed in its risks, and answers linked
      to the exact passage in the report.
      <span
        aria-hidden
        className="absolute -bottom-1.5 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 rounded-[3px] bg-black [@media(max-height:740px)]:-top-1.5 [@media(max-height:740px)]:bottom-auto"
      />
    </div>
  );
}
