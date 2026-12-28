/** A titled part of the company page, and the small grey print used across it. */
import type { ReactNode } from "react";

/** `beside`: controls right after the title. Not at the right end, where the floating book button would cover them. */
export function Section({ title, beside, children }: { title: string; beside?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        {beside}
      </div>
      {children}
    </section>
  );
}

export function SmallPrint({ children }: { children: ReactNode }) {
  return <p className="text-sm text-gray-500">{children}</p>;
}
