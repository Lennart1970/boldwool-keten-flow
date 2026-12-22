-- Additive nullable semantic-similarity group. Does not change category or topic.
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS semsim_group text;
