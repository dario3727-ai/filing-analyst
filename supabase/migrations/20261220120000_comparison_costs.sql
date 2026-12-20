-- What each Risk Factors comparison actually cost in Claude calls
-- (decisions 2026-12-20). Website comparisons are logged in the private
-- ingestion_runs table (it holds visitor keys); this view exposes only the
-- comparison's company, years, model, token counts, cost and date, summed
-- over its successful runs (a retry of failed summaries adds to the first).
-- The view runs with its owner's rights, so visitors read these columns
-- without reading ingestion_runs.

create view public.comparison_costs as
select
  company_id,
  (params ->> 'from')::int as from_year,
  (params ->> 'to')::int as to_year,
  max(params ->> 'model') as model,
  sum((counts ->> 'summaries')::int)::int as summaries,
  sum((counts ->> 'input_tokens')::bigint)::bigint as input_tokens,
  sum((counts ->> 'output_tokens')::bigint)::bigint as output_tokens,
  sum((counts ->> 'cost_usd')::numeric) as cost_usd,
  max(finished_at) as finished_at
from public.ingestion_runs
where params ->> 'mode' = 'risks'
  and status = 'success'
  and company_id is not null
group by company_id, (params ->> 'from')::int, (params ->> 'to')::int;

revoke all on public.comparison_costs from public, anon, authenticated;
grant select on public.comparison_costs to anon, authenticated;
