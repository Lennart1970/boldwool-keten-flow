-- Live storage columns on public.items, plus the private bucket they point at.
-- This change was already applied on Boldwool Content Index and was not
-- recorded in schema_migrations. The timestamp sits before
-- add_semantic_image_vectors, which reads items.storage_path.
--
-- Bucket boldwool-files is private (public = false). This statement inserts
-- the bucket only when it is missing. It does not update an existing bucket
-- and does not touch stored objects.

alter table public.items
  add column if not exists storage_bucket text,
  add column if not exists storage_path text,
  add column if not exists storage_mime_type text,
  add column if not exists storage_size_bytes bigint,
  add column if not exists storage_synced_at timestamptz,
  add column if not exists storage_error text;

insert into storage.buckets (id, name, public)
values ('boldwool-files', 'boldwool-files', false)
on conflict (id) do nothing;
