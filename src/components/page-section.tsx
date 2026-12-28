/** A titled part of the company page, and the small grey print used across it. */
import type { ReactNode } from "react";

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

export function SmallPrint({ children }: { children: ReactNode }) {
  return <p className="text-sm text-gray-500">{children}</p>;
}
