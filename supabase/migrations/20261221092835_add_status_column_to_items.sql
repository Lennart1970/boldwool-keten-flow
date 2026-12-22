-- Recorded from live migration add_status_column_to_items.
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS status text;
