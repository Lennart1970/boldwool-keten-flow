-- Stap 5 van de centrale Boldwool-database: prompts, workers, runs, links.
-- Zie mcp-docs-instructie.md (stap 5 en 6). Idempotent waar redelijk.
-- NIET automatisch toegepast: Lennart of zijn bouwer draait deze migratie
-- zelf op Supabase. Concept-workers zijn alleen data en draaien niet.

create table if not exists public.prompts (
  id text primary key,
  name text not null,
  version int not null check (version >= 1),
  purpose text not null default '',
  template text not null,
  input_schema jsonb,
  output_schema jsonb,
  model_hint text,
  status text not null default 'draft'
    check (status in ('draft', 'approved', 'deprecated')),
  approved_by text,
  approved_at timestamptz,
  checksum text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (name, version),
  check (status <> 'approved' or approved_by is not null)
);

create table if not exists public.workers (
  id text primary key,
  name text not null,
  kind text not null default 'configured'
    check (kind in ('built_in', 'configured', 'concept_squad')),
  source text,
  mandate text not null default '',
  prompt_id text references public.prompts (id),
  schedule text,
  tools text[] not null default '{}',
  boundaries jsonb not null default '{}'::jsonb,
  status text not null default 'concept'
    check (status in ('concept', 'active', 'paused', 'stopped')),
  dossier_ref text,
  stop_condition text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.runs (
  id uuid primary key default gen_random_uuid(),
  worker_id text not null references public.workers (id),
  prompt_id text,
  model text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running'
    check (status in ('running', 'ok', 'error', 'waiting_approval')),
  input_refs jsonb,
  output_summary text,
  output_ref text,
  approved boolean,
  approved_by text,
  error text
);

create table if not exists public.links (
  id uuid primary key default gen_random_uuid(),
  source_type text not null,
  source_id text not null,
  target_type text not null,
  target_id text not null,
  relation text not null,
  created_at timestamptz not null default now(),
  unique (source_type, source_id, target_type, target_id, relation)
);

-- Kolommen toevoegen als een eerdere (deel)versie van deze tabellen al bestaat.
alter table public.workers add column if not exists kind text not null default 'configured';
alter table public.workers add column if not exists source text;
alter table public.runs add column if not exists model text;

create index if not exists prompts_status_idx on public.prompts (status);
create index if not exists prompts_name_idx on public.prompts (name);
create index if not exists workers_status_idx on public.workers (status);
create index if not exists workers_kind_idx on public.workers (kind);
create index if not exists runs_worker_started_idx on public.runs (worker_id, started_at desc);
create index if not exists runs_status_started_idx on public.runs (status, started_at desc);
create index if not exists links_source_idx on public.links (source_type, source_id);
create index if not exists links_target_idx on public.links (target_type, target_id);

alter table public.prompts enable row level security;
alter table public.workers enable row level security;
alter table public.runs enable row level security;
alter table public.links enable row level security;

revoke all on table public.prompts from anon, authenticated, public;
revoke all on table public.workers from anon, authenticated, public;
revoke all on table public.runs from anon, authenticated, public;
revoke all on table public.links from anon, authenticated, public;

-- Zelfde patroon als de items-migratie: alleen de app-rol, als die bestaat.
do $$
declare
  t text;
begin
  if exists (select 1 from pg_roles where rolname = 'boldwool_app') then
    foreach t in array array['prompts', 'workers', 'runs', 'links'] loop
      execute format(
        'grant select, insert, update, delete on table public.%I to boldwool_app', t);
      if not exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = t
          and policyname = t || '_app_all'
      ) then
        execute format(
          'create policy %I on public.%I for all to boldwool_app using (true) with check (true)',
          t || '_app_all', t);
      end if;
    end loop;
  end if;
end $$;
