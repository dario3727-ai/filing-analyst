"use client";

/**
 * Company search box with suggestions. Enter (or a click on a suggestion)
 * opens /company/TICKER, which picks its own years: the latest 3 for the
 * numbers and the latest 2 downloaded 10-Ks for the text (decisions
 * 2026-12-01). Only companies already ingested match.
 */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { exactCompany, matchCompanies, type CompanyOption } from "@/lib/web/search";

interface Props {
  companies: readonly CompanyOption[];
  /** Prefill (results page): the company currently shown. */
  initialTicker?: string;
}

export function SearchForm({ companies, initialTicker }: Props) {
  const router = useRouter();
  const initial = initialTicker ? exactCompany(companies, initialTicker) : undefined;
  const [query, setQuery] = useState(initial ? `${initial.ticker} · ${initial.name}` : "");
  const [selected, setSelected] = useState<CompanyOption | undefined>(initial);
  const [highlight, setHighlight] = useState(0);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const suggestions = selected ? [] : matchCompanies(companies, query);

  function go(company: CompanyOption) {
    router.push(`/company/${company.ticker}`);
  }

  function choose(company: CompanyOption) {
    setSelected(company);
    setQuery(`${company.ticker} · ${company.name}`);
    setOpen(false);
    setMessage(null);
    go(company);
  }

  function submit() {
    const company = selected ?? exactCompany(companies, query) ?? suggestions[highlight];
    if (!company) {
      setMessage(query.trim() === "" ? "Type a company name or ticker." : `No loaded company matches "${query.trim()}".`);
      return;
    }
    go(company);
  }

  return (
    <form
      className="flex w-full max-w-xl flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="relative">
        <input
          type="search"
          aria-label="Search companies"
          placeholder="Search a company (e.g. Walmart or WMT)"
          autoComplete="off"
          className="w-full rounded-full border border-gray-300 px-5 py-3 outline-none focus:border-gray-500"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelected(undefined);
            setHighlight(0);
            setOpen(true);
            setMessage(null);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setHighlight((h) => Math.min(h + 1, suggestions.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlight((h) => Math.max(h - 1, 0));
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
        />
        {open && suggestions.length > 0 && (
          <ul className="absolute z-10 mt-1 w-full border border-gray-300 bg-white" role="listbox">
            {suggestions.map((c, i) => (
              <li
                key={c.ticker}
                role="option"
                aria-selected={i === highlight}
                className={`cursor-pointer px-5 py-2 ${i === highlight ? "bg-gray-100" : ""}`}
                // mousedown fires before the input's blur closes the list
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(c);
                }}
              >
                <span className="font-mono">{c.ticker}</span> · {c.name}
              </li>
            ))}
          </ul>
        )}
      </div>

      {message && <p className="px-5 text-sm text-red-700">{message}</p>}
      <p className="px-5 text-xs text-gray-500">Press Enter to search. Loaded: {companies.map((c) => c.ticker).join(", ")}.</p>
    </form>
  );
}
