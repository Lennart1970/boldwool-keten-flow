-- Recorded from live project Boldwool Content Index (mnhmmzybmhfvkjcbpttg).
-- Idempotent so a later apply against the live database is a no-op.

create table if not exists public.previews (
  file_id text primary key references public.items(file_id) on delete cascade,
  mime_type text not null,
  bytes bytea not null,
  updated_at timestamptz not null default now()
);

alter table public.previews enable row level security;
revoke all on table public.previews from anon, authenticated, public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'boldwool_app') then
    grant select, insert, update, delete on table public.previews to boldwool_app;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'previews' and policyname = 'previews_app_all'
    ) then
      create policy previews_app_all on public.previews
        for all to boldwool_app using (true) with check (true);
    end if;
  end if;
end $$;
