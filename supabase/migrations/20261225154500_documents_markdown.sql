-- Google Docs exported as Markdown for the Boldwool MCP document tools.
-- Private bucket boldwool-docs. Objects live at docs/<file_id>.md.
-- content holds the Markdown so search_docs can use full-text search.
-- drive_modified_at is the Drive modifiedTime used by the incremental sync.

insert into storage.buckets (id, name, public)
values ('boldwool-docs', 'boldwool-docs', false)
on conflict (id) do nothing;

create table if not exists public.documents (
  file_id text primary key,
  name text not null default '',
  summary text not null default '',
  topic text not null default '',
  tags text not null default '',
  usage_status text not null default '',
  modified_date date,
  drive_modified_at timestamptz,
  url text not null default '',
  original_folder text not null default '',
  original_path text not null default '',
  storage_path text not null default '',
  content text not null default '',
  word_count integer not null default 0,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  content_tsv tsvector generated always as (
    to_tsvector(
      'simple',
      coalesce(name, '') || ' ' ||
      coalesce(summary, '') || ' ' ||
      coalesce(tags, '') || ' ' ||
      coalesce(topic, '') || ' ' ||
      left(coalesce(content, ''), 200000)
    )
  ) stored
);

create index if not exists documents_content_tsv_idx
  on public.documents using gin (content_tsv);

create index if not exists documents_visible_modified_idx
  on public.documents (modified_date desc, file_id)
  where deleted = false and usage_status <> 'private';

create index if not exists documents_topic_idx on public.documents (topic);
create index if not exists documents_usage_idx on public.documents (usage_status);

alter table public.documents enable row level security;

revoke all on table public.documents from anon, authenticated, public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'boldwool_app') then
    grant select, insert, update, delete on table public.documents to boldwool_app;
    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'documents' and policyname = 'documents_app_all'
    ) then
      create policy documents_app_all on public.documents
        for all to boldwool_app using (true) with check (true);
    end if;
  end if;
end $$;
