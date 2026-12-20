-- How much of the plan's space is used (decisions 2026-12-20): the website
-- pauses new 10-K downloads at 90% of the database or of file storage.
-- Read-only. Security definer so it can read the database size and the
-- storage bucket's object sizes; callable only with the secret key
-- (service_role), never by visitors.

create or replace function public.space_used()
returns table (database_bytes bigint, storage_bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    pg_catalog.pg_database_size(pg_catalog.current_database()) as database_bytes,
    coalesce(
      (select sum((o.metadata ->> 'size')::bigint) from storage.objects o where o.bucket_id = 'raw-filings'),
      0
    )::bigint as storage_bytes;
$$;

revoke all on function public.space_used() from public, anon, authenticated;
grant execute on function public.space_used() to service_role;
