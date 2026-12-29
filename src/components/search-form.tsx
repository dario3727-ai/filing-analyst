"use client";

/**
 * Company search box with suggestions from every SEC ticker
 * (decisions 2026-12-18). As the user types, it asks /api/companies/search
 * (after a short pause, ignoring answers that arrive out of order).
 * Enter (or a click on a suggestion) opens /company/TICKER; companies not
 * loaded yet are marked, and their page says so. On the landing page a click
 * on the empty box already lists well-known companies, to scroll through
 * (`starters`).
 */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { displayName } from "@/lib/web/company-name";
import type { SearchResult } from "@/lib/web/company-search";

interface Props {
  /** Prefill (results page): the company currently shown. */
  initial?: { ticker: string; name: string };
  /** "large" on the landing page. */
  size?: "large" | "normal";
  /** List well-known companies while nothing is typed. */
  starters?: boolean;
}

/** Wait after the last keystroke before asking the server. */
const TYPING_PAUSE_MS = 150;

async function fetchCompanies(path: string): Promise<SearchResult[]> {
  const response = await fetch(`/api/companies/${path}`);
  if (!response.ok) throw new Error(`search failed with HTTP ${response.status}`);
  const body = (await response.json()) as { results?: SearchResult[] };
  return body.results ?? [];
}

/** The result the query names exactly (ticker or full name, any case), if any. */
function exactResult(results: readonly SearchResult[], query: string): SearchResult | undefined {
  const q = query.trim().toLowerCase();
  return results.find((r) => r.ticker.toLowerCase() === q || r.name.toLowerCase() === q);
}

export function SearchForm({ initial, size = "normal", starters = false }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState(initial ? `${initial.ticker} · ${initial.name}` : "");
  const [selected, setSelected] = useState(initial !== undefined);
  // Results and the query they answer, so Enter never acts on an older answer.
  const [results, setResults] = useState<{ query: string; items: SearchResult[] }>({ query: "", items: [] });
  const [starting, setStarting] = useState<SearchResult[]>([]);
  // -1: none. A typed search marks its best match; the starting list marks nothing until an arrow key.
  const [highlight, setHighlight] = useState(-1);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latestRequest = useRef(0);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  // Asked for with the page, so the list is there at the first click. Without it the box works as usual.
  useEffect(() => {
    if (starters) fetchCompanies("starters").then(setStarting, () => {});
  }, [starters]);

  // The arrow keys can move past the part of the list in view.
  useEffect(() => {
    list.current?.children[highlight]?.scrollIntoView({ block: "nearest" });
  }, [highlight]);

  const typed = query.trim();
  const suggestions = selected ? [] : typed === "" ? starting : results.query === typed ? results.items : [];

  /** Asks the server; only the newest request's answer is kept. */
  async function search(q: string): Promise<SearchResult[] | undefined> {
    const id = ++latestRequest.current;
    try {
      const items = await fetchCompanies(`search?q=${encodeURIComponent(q)}`);
      if (id === latestRequest.current) setResults({ query: q, items });
      return items;
    } catch {
      if (id === latestRequest.current) setMessage("Search isn't working right now. Try again in a moment.");
      return undefined;
    }
  }

  function go(company: SearchResult) {
    router.push(`/company/${company.ticker}`);
  }

  function choose(company: SearchResult) {
    setSelected(true);
    setQuery(`${company.ticker} · ${displayName(company.name, company.ticker)}`);
    setOpen(false);
    setMessage(null);
    go(company);
  }

  async function submit() {
    if (selected) {
      if (initial) router.push(`/company/${initial.ticker}`);
      return;
    }
    const q = query.trim();
    if (q === "") {
      const picked = suggestions[highlight];
      if (open && picked) return choose(picked);
      setMessage("Type a company name or ticker.");
      return;
    }
    // Enter pressed before the suggestions arrived: ask now.
    clearTimeout(timer.current);
    const items = results.query === q ? results.items : await search(q);
    if (items === undefined) return;
    const company = exactResult(items, q) ?? items[highlight] ?? items[0];
    if (company) go(company);
    else setMessage(`No SEC-listed company matches "${q}".`);
  }

  return (
    <form
      className={`flex w-full min-w-0 flex-col gap-2 ${size === "large" ? "" : "max-w-[520px]"}`}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="relative">
        <input
          type="search"
          aria-label="Search companies"
          placeholder="Search any company (e.g. Walmart or WMT)"
          autoComplete="off"
          className={`w-full appearance-none rounded-full border border-gray-400 px-6 text-ellipsis outline-none focus:border-black ${size === "large" ? "h-14 text-[17px]" : "h-12"}`}
          value={query}
          onChange={(e) => {
            const value = e.target.value;
            setQuery(value);
            setSelected(false);
            setHighlight(value.trim() === "" ? -1 : 0);
            setOpen(true);
            setMessage(null);
            clearTimeout(timer.current);
            const q = value.trim();
            if (q !== "") timer.current = setTimeout(() => void search(q), TYPING_PAUSE_MS);
          }}
          onFocus={() => setOpen(true)}
          // Also when it already has the focus but Escape closed the list.
          onClick={() => setOpen(true)}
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
          <ul
            ref={list}
            role="listbox"
            tabIndex={-1}
            // The starting list ends mid-row, which shows there is more below.
            className={`absolute z-10 mt-2 w-full rounded-2xl border border-gray-300 bg-white py-2 ${typed === "" ? "max-h-80 overflow-y-auto overscroll-contain [scrollbar-width:thin]" : "overflow-hidden"}`}
            // Dragging the scroll bar must not take the focus from the box, which would close the list.
            onMouseDown={(e) => e.preventDefault()}
          >
            {suggestions.map((c, i) => (
              <li
                key={c.ticker}
                role="option"
                aria-selected={i === highlight}
                className={`flex min-h-12 cursor-pointer items-center justify-between gap-3 px-6 py-1.5 ${i === highlight ? "bg-gray-100" : "hover:bg-gray-50"}`}
                // mousedown fires before the input's blur closes the list
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(c);
                }}
              >
                <span>
                  <span className="mr-4 inline-block min-w-14 font-mono text-[15px]">{c.ticker}</span>
                  {displayName(c.name, c.ticker)}
                </span>
                {!c.loaded && <span className="shrink-0 text-xs text-gray-500">not loaded yet</span>}
              </li>
            ))}
          </ul>
        )}
      </div>

      {message && <p className="px-6 text-sm text-red-700">{message}</p>}
    </form>
  );
}
