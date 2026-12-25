-- Postgres tsvector values are limited to 1 MB. Very long Markdown exports
-- overflow a generated vector built from the full content, so index a prefix.
-- search_docs still matches the full content with ILIKE.

drop index if exists public.documents_content_tsv_idx;

alter table public.documents drop column if exists content_tsv;

alter table public.documents
  add column content_tsv tsvector generated always as (
    to_tsvector(
      'simple',
      coalesce(name, '') || ' ' ||
      coalesce(summary, '') || ' ' ||
      coalesce(tags, '') || ' ' ||
      coalesce(topic, '') || ' ' ||
      left(coalesce(content, ''), 200000)
    )
  ) stored;

create index if not exists documents_content_tsv_idx
  on public.documents using gin (content_tsv);
