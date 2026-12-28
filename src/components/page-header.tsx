/**
 * The top row of a company's page: Filer, the search box, and room on the
 * right for the round book button, which floats there so it stays in reach
 * while scrolling (filing-panel.tsx).
 */
import Link from "next/link";
import { HeaderSearch } from "./header-search";

export function PageHeader({ company }: { company: { ticker: string; name: string } }) {
  return (
    <header className="flex items-center gap-3 pr-14 sm:gap-7">
      <Link href="/" className="py-1.5 text-2xl font-semibold tracking-tight">
        Filer
      </Link>
      <HeaderSearch key={company.ticker} company={company} />
    </header>
  );
}
