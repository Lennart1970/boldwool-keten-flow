-- Additive low-resolution image pointers on public.items.
-- Original storage_bucket / storage_path objects stay unchanged.
-- Low-res files are new objects under _lowres/ in private bucket boldwool-files.

alter table public.items
  add column if not exists low_res_path text,
  add column if not exists low_res_mime_type text,
  add column if not exists low_res_size_bytes bigint,
  add column if not exists low_res_generated_at timestamptz;

create index if not exists items_low_res_path_idx
  on public.items (low_res_path)
  where low_res_path is not null;
