-- A short introduction of each company, written by Claude from the Business
-- section of its newest annual report (decisions 2026-12-23). One row per
-- report, so an intro is written once and again only when a new report
-- arrives. A report that gave none is kept too, so it isn't paid for twice.

create table public.company_intros (
  id bigint generated always as identity primary key,
  company_id bigint not null references public.companies (id) on delete cascade,
  filing_id bigint not null references public.filings (id) on delete cascade,
  -- written: shown. no_business: the report has no usable Business section.
  -- rejected: the drafts failed the checks (the last one is kept, not shown).
  status text not null check (status in ('written', 'no_business', 'rejected')),
  -- [{ "text": "...", "sources": ["cited passage", ...] }]
  sentences jsonb not null default '[]'::jsonb,
  problems text[] not null default '{}',                 -- why a draft was rejected
  attempts int not null default 0 check (attempts >= 0),
  model text,                                            -- null when Claude wasn't called
  input_tokens int not null default 0 check (input_tokens >= 0),
  output_tokens int not null default 0 check (output_tokens >= 0),
  cost_usd numeric,
  created_at timestamptz not null default now(),
  constraint company_intros_one_per_filing unique (filing_id)
);

create index company_intros_company_idx on public.company_intros (company_id);

-- Derived from public filings: read-only for the browser key, like chunks.
alter table public.company_intros enable row level security;
revoke all on public.company_intros from anon, authenticated;
grant select on public.company_intros to anon, authenticated;
create policy "Public read" on public.company_intros for select to anon, authenticated using (true);
