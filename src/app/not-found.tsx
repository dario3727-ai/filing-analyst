/** Shown for an address Filer doesn't have, usually a mistyped ticker: says so, with the search box to try again. */
import { NoCompany } from "@/components/filing-panel";
import { SearchForm } from "@/components/search-form";
import Link from "next/link";

export const metadata = { title: "Not found · Filer" };

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 px-4 pt-6 pb-24">
      <NoCompany />
      <Link href="/" className="text-6xl font-semibold tracking-tighter">
        Filer
      </Link>
      <div className="flex w-full max-w-[600px] flex-col gap-6">
        <h1 className="text-center text-lg">There&apos;s no company at this address. Search by name or ticker:</h1>
        <SearchForm size="large" />
      </div>
    </main>
  );
}
