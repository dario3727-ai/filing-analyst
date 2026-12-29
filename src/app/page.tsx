/**
 * Landing page: the name, a company search box, and a few companies whose
 * pages are complete (decisions 2026-12-27).
 */
import Link from "next/link";
import { Suspense } from "react";
import { SearchForm } from "@/components/search-form";
import { WelcomeBubble } from "@/components/welcome-bubble";
import { featuredCompanies } from "@/lib/web/featured";
import { listFeaturedCandidates } from "@/lib/web/queries";

// Reads the database at request time, so it streams inside <Suspense>; the search box is there at once.
async function Featured() {
  const companies = featuredCompanies(await listFeaturedCandidates());
  if (companies.length === 0) return null;
  return (
    <>
      <p className="text-sm text-gray-500">Already loaded</p>
      <ul className="flex flex-wrap justify-center gap-2">
        {companies.map((c) => (
          <li key={c.ticker}>
            <Link href={`/company/${c.ticker}`} className="flex min-h-11 items-center rounded-full border border-gray-300 px-4.5 text-[15px] hover:border-gray-500">
              {c.label}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 px-4 pt-6 pb-24">
      <h1 className="text-6xl font-semibold tracking-tighter">Filer</h1>
      <div className="flex w-full max-w-[600px] flex-col gap-6">
        <div className="relative">
          <SearchForm size="large" />
          <WelcomeBubble />
        </div>
        {/* A fixed height, so the page doesn't jump when the companies arrive. */}
        <div className="flex min-h-32 flex-col items-center gap-3">
          <Suspense fallback={null}>
            <Featured />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
