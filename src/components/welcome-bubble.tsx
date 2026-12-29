"use client";

/**
 * A bubble tied to the search bar by a line that says what the site does. It
 * opens by itself on the first visit only (lib/web/welcome.ts). Any click or
 * tap closes it, and still does what it would have done, so a company can be
 * opened straight away. An "i" then fades in where the line ended; clicking it
 * brings the bubble back.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { createWelcome } from "@/lib/web/welcome";

const welcome = createWelcome(() => window.localStorage);

const HIDDEN = "pointer-events-none opacity-0";

export function WelcomeBubble() {
  // The server can't know whether this is a first visit, so it draws neither the bubble nor the "i".
  const open = useSyncExternalStore<boolean | null>(welcome.subscribe, welcome.isOpen, () => null);
  const icon = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    welcome.shown();
    const onKey = (e: KeyboardEvent) => {
      // Enter in the search box or on a link leaves the page; on the "i" it is a click, which already closes.
      if (e.key === "Escape" || (e.key === "Enter" && e.target !== icon.current)) welcome.close();
    };
    document.addEventListener("pointerdown", welcome.close, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", welcome.close, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  if (open === null) return null;
  return (
    <>
      {/* Centered on the end of the bubble's line. The button is larger than its circle, for thumbs. */}
      <button
        ref={icon}
        type="button"
        aria-label="What is Filer?"
        aria-expanded={open}
        aria-controls="welcome-bubble"
        onClick={welcome.toggle}
        className={`absolute bottom-full left-[33px] flex h-10 w-10 -translate-x-1/2 cursor-pointer items-center justify-center text-gray-500 transition-[opacity,color] duration-300 hover:text-black starting:opacity-0 ${open ? HIDDEN : "delay-150"}`}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <path d="M12 11v6M12 7.2v.1" />
        </svg>
      </button>
      {/* Above the name, its line running down past it to the search bar; in a window too short for that, right below the bar. */}
      <div
        id="welcome-bubble"
        role="note"
        className={`absolute bottom-full left-0 z-20 mb-27 w-80 rounded-2xl bg-black px-4.5 py-3.5 text-sm leading-relaxed text-pretty text-white transition-[opacity,visibility] duration-300 starting:opacity-0 [@media(max-height:760px)]:top-full [@media(max-height:760px)]:bottom-auto [@media(max-height:760px)]:mt-5 [@media(max-height:760px)]:mb-0 ${open ? "" : `invisible ${HIDDEN}`}`}
      >
        Search any company that files a <span className="whitespace-nowrap">10-K</span> or <span className="whitespace-nowrap">20-F</span> with
        the SEC. You can check the financials, see which risk factors changed and ask questions about the report. Try one that isn&apos;t loaded
        yet to watch it work.
        {/* The line is as long as the bubble's margin, and ends in a dot on the bar's edge. */}
        <span
          aria-hidden
          className="absolute top-full left-8 flex h-27 w-0.5 flex-col items-center justify-end bg-black [@media(max-height:760px)]:top-auto [@media(max-height:760px)]:bottom-full [@media(max-height:760px)]:h-5 [@media(max-height:760px)]:justify-start"
        >
          <span className="-my-1 h-2 w-2 shrink-0 rounded-full bg-black" />
        </span>
      </div>
    </>
  );
}
