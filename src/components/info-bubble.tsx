"use client";

/**
 * The small "i" that explains a part of the page in a black bubble, joined to
 * it by a line (decisions 2026-12-29). `InfoBubble` goes after a section's
 * title; the home page's bubble (welcome-bubble.tsx) shares its look and the
 * way it closes: on any click or tap, or Escape.
 */
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { placeBubble, type BubblePlace } from "@/lib/web/bubble-place";

export const BUBBLE_LOOK =
  "absolute z-20 w-80 rounded-2xl bg-black px-4.5 py-3.5 text-sm leading-relaxed font-normal tracking-normal text-pretty whitespace-normal text-white starting:opacity-0";
export const ICON_LOOK = "flex h-10 w-10 cursor-pointer items-center justify-center hover:text-black";

export function InfoIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 11v6M12 7.2v.1" />
    </svg>
  );
}

/** The dot at the end of a bubble's line. */
export function LineDot() {
  return <span className="-my-1 h-2 w-2 shrink-0 rounded-full bg-black" />;
}

/**
 * Closes an open bubble on any click, tap, Escape or Enter. The click still
 * does what it would have done. The "i" must ignore the pointer while open, or
 * the click that closes would open it again; Enter on it is a click already.
 */
export function useCloseOnAnything(open: boolean, close: () => void, icon: RefObject<HTMLButtonElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || (e.key === "Enter" && e.target !== icon.current)) close();
    };
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, close, icon]);
}

/** `label`: what a screen reader calls the "i", e.g. "About Ask the filings". */
export function InfoBubble({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<BubblePlace>({ left: 0, line: 0, below: false });
  const icon = useRef<HTMLButtonElement>(null);
  const [close] = useState(() => () => setOpen(false));
  useCloseOnAnything(open, close, icon);

  function toggle() {
    const button = icon.current;
    if (!open && button) {
      const section = (button.closest("section") ?? document.body).getBoundingClientRect();
      setPlace(placeBubble(button.getBoundingClientRect(), section, button.closest("h2")?.getBoundingClientRect().top));
    }
    setOpen(!open);
  }

  return (
    <span className="relative -my-1.5 inline-block align-middle">
      <button
        ref={icon}
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={toggle}
        className={`${ICON_LOOK} transition-colors duration-300 ${open ? "pointer-events-none text-black" : "text-gray-500"}`}
      >
        <InfoIcon />
      </button>
      {/* Not laid out while closed, so it can't widen a phone's page. The line reaches the circle, 10px inside the button. */}
      <span
        role="note"
        style={{ left: place.left }}
        className={`${BUBBLE_LOOK} transition-[opacity,display] transition-discrete duration-300 ${place.below ? "top-full mt-2.5" : "bottom-full mb-2.5"} ${open ? "block" : "pointer-events-none hidden opacity-0"}`}
      >
        {children}
        <span
          aria-hidden
          style={{ left: place.line - 1 }}
          className={`absolute flex h-5 w-0.5 flex-col items-center bg-black ${place.below ? "bottom-full justify-start" : "top-full justify-end"}`}
        >
          <LineDot />
        </span>
      </span>
    </span>
  );
}
