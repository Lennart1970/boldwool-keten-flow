-- Recorded from live project Boldwool Content Index (mnhmmzybmhfvkjcbpttg).
-- Idempotent so a later apply against the live database is a no-op.

create table if not exists public.items (
  file_id text primary key,
  name text not null default '',
  url text not null default '',
  category text not null default '',
  mime_type text not null default '',
  size_bytes text not null default '',
  modified_date text not null default '',
  original_folder text not null default '',
  original_path text not null default '',
  summary text not null default '',
  topic text not null default '',
  has_people text not null default '',
  orientation text not null default '',
  quality text not null default '',
  tags text not null default '',
  usage_status text not null default '',
  wool text not null default '',
  dirty boolean not null default false,
  local_updated_at timestamptz,
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  preview_path text,
  search_vector tsvector generated always as (
    to_tsvector(
      'simple',
      coalesce(name, '') || ' ' ||
      coalesce(summary, '') || ' ' ||
      coalesce(tags, '') || ' ' ||
      coalesce(original_path, '') || ' ' ||
      coalesce(topic, '')
    )
  ) stored
);

create index if not exists items_search_idx on public.items using gin (search_vector);
create index if not exists items_category_idx on public.items (category);
create index if not exists items_wool_idx on public.items (wool);
create index if not exists items_usage_idx on public.items (usage_status);
create index if not exists items_quality_idx on public.items (quality);
create index if not exists items_people_idx on public.items (has_people);
create index if not exists items_orientation_idx on public.items (orientation);
create index if not exists items_topic_idx on public.items (topic);
create index if not exists items_dirty_idx on public.items (dirty) where dirty;
create index if not exists items_modified_idx on public.items (modified_date desc);
create index if not exists items_name_idx on public.items (name);

create table if not exists public.settings (
  key text primary key,
  value text not null default ''
);

alter table public.items enable row level security;
alter table public.settings enable row level security;

revoke all on table public.items from anon, authenticated, public;
revoke all on table public.settings from anon, authenticated, public;

-- Live grants and policies for boldwool_app were present on the database
-- even though they were not stored in schema_migrations.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'boldwool_app') then
    grant select, insert, update, delete on table public.items to boldwool_app;
    grant select, insert, update, delete on table public.settings to boldwool_app;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'items' and policyname = 'items_app_all'
    ) then
      create policy items_app_all on public.items
        for all to boldwool_app using (true) with check (true);
    end if;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'settings' and policyname = 'settings_app_all'
    ) then
      create policy settings_app_all on public.settings
        for all to boldwool_app using (true) with check (true);
    end if;
  end if;
end $$;
