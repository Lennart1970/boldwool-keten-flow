-- Recorded from live migration add_content_sha256_to_items.
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS content_sha256 text;
CREATE INDEX IF NOT EXISTS items_content_sha256_idx ON public.items (content_sha256);
