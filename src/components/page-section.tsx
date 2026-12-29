/** A titled part of the company page, and the small grey print used across it. */
import type { ReactNode } from "react";
import { InfoBubble } from "./info-bubble";

/** `beside`: controls at the right end of the title's line. `info`: what the "i" after the title says. */
export function Section({ title, info, beside, children }: { title: string; info?: ReactNode; beside?: ReactNode; children: ReactNode }) {
  const lastWord = title.lastIndexOf(" ") + 1;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        {info ? (
          // The "i" stays on the last word's line. The label keeps the explanation out of the heading's name.
          <h2 aria-label={title} className="text-xl font-semibold tracking-tight">
            {title.slice(0, lastWord)}
            <span className="whitespace-nowrap">
              {title.slice(lastWord)}
              <InfoBubble label={`About ${title}`}>{info}</InfoBubble>
            </span>
          </h2>
        ) : (
          <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        )}
        {beside}
      </div>
      {children}
    </section>
  );
}

export function SmallPrint({ children }: { children: ReactNode }) {
  return <p className="text-sm text-gray-500">{children}</p>;
}
