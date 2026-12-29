/** An on/off switch with its label; the whole line is the button. */
import type { ReactNode } from "react";

export function Switch({ on, onChange, className = "", children }: { on: boolean; onChange: (on: boolean) => void; className?: string; children: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={`flex cursor-pointer items-center gap-2.5 py-2 ${className}`}>
      <span aria-hidden className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${on ? "bg-black" : "bg-gray-500"}`}>
        <span className={`h-4 w-4 rounded-full bg-white transition-transform ${on ? "translate-x-4" : ""}`} />
      </span>
      {children}
    </button>
  );
}
