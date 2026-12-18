-- Phase 1, step 1: every ticker the SEC knows, for company search
-- (decisions 2026-12-18). Filled from the SEC's company_tickers.json by
-- `npm run tickers:refresh` (about 10,000 rows, one SEC request). Search
-- reads this table; `companies` stays the list of companies actually loaded.

create table public.sec_tickers (
  ticker text primary key check (ticker = upper(ticker) and ticker <> ''),
  cik text not null check (cik ~ '^[0-9]{10}$'),  -- 10 digits, like companies.cik
  name text not null,
  -- When the refresh last saw this ticker; tickers the SEC dropped are deleted by age.
  refreshed_at timestamptz not null default now()
);

-- One company can have several tickers (share classes such as BRK-A / BRK-B).
create index sec_tickers_cik_idx on public.sec_tickers (cik);

-- Public SEC data: read-only for the browser key, like companies.
alter table public.sec_tickers enable row level security;
revoke all on public.sec_tickers from anon, authenticated;
grant select on public.sec_tickers to anon, authenticated;
create policy "Public read" on public.sec_tickers for select to anon, authenticated using (true);
