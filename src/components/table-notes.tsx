"use client";

/**
 * The numbered notes under a table (decisions 2026-12-30): the first three,
 * and the rest behind a drop-down button.
 */
import { useId, useState } from "react";

const ALWAYS_SHOWN = 3;

export function TableNotes({ notes }: { notes: { n: number; text: string }[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (notes.length === 0) return null;
  return (
    <div className="text-[13px] text-gray-600">
      <ol id={id} className="list-none">
        {(open ? notes : notes.slice(0, ALWAYS_SHOWN)).map((n) => (
          <li key={n.n}>
            <sup>{n.n}</sup> {n.text}
          </li>
        ))}
      </ol>
      {notes.length > ALWAYS_SHOWN && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="flex min-h-11 cursor-pointer items-center gap-1.5 text-sm hover:text-black"
        >
          {open ? "Show fewer notes" : `Show all ${notes.length} notes`}
          <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className={open ? "rotate-180" : ""}>
            <path d="M2.5 4.5 6 8l3.5-3.5" />
          </svg>
        </button>
      )}
    </div>
  );
}
