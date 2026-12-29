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
import { BUBBLE_LOOK, ICON_LOOK, InfoIcon, LineDot, useCloseOnAnything } from "./info-bubble";

const welcome = createWelcome(() => window.localStorage);

const HIDDEN = "pointer-events-none opacity-0";

export function WelcomeBubble() {
  // The server can't know whether this is a first visit, so it draws neither the bubble nor the "i".
  const open = useSyncExternalStore<boolean | null>(welcome.subscribe, welcome.isOpen, () => null);
  const icon = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) welcome.shown();
  }, [open]);
  useCloseOnAnything(open === true, welcome.close, icon);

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
        className={`${ICON_LOOK} absolute bottom-full left-[33px] -translate-x-1/2 text-gray-500 transition-[opacity,color] duration-300 starting:opacity-0 ${open ? HIDDEN : "delay-150"}`}
      >
        <InfoIcon />
      </button>
      {/* Above the name, its line running down past it to the search bar; in a window too short for that, right below the bar. */}
      <div
        id="welcome-bubble"
        role="note"
        className={`${BUBBLE_LOOK} bottom-full left-0 mb-27 transition-[opacity,visibility] duration-300 [@media(max-height:760px)]:top-full [@media(max-height:760px)]:bottom-auto [@media(max-height:760px)]:mt-5 [@media(max-height:760px)]:mb-0 ${open ? "" : `invisible ${HIDDEN}`}`}
      >
        Search any company that files a <span className="whitespace-nowrap">10-K</span> or <span className="whitespace-nowrap">20-F</span> with
        the SEC. You can check the financials, see which risk factors changed and ask questions about the report. Try one that isn&apos;t loaded
        yet to watch it work.
        {/* The line is as long as the bubble's margin, and ends in a dot on the bar's edge. */}
        <span
          aria-hidden
          className="absolute top-full left-8 flex h-27 w-0.5 flex-col items-center justify-end bg-black [@media(max-height:760px)]:top-auto [@media(max-height:760px)]:bottom-full [@media(max-height:760px)]:h-5 [@media(max-height:760px)]:justify-start"
        >
          <LineDot />
        </span>
      </div>
    </>
  );
}
