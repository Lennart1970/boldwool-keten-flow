-- Recorded from live migration add_semantic_image_vectors.
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS image_embedding vector(512), ADD COLUMN IF NOT EXISTS image_embedding_model text;
CREATE INDEX IF NOT EXISTS items_image_embedding_hnsw_idx ON public.items USING hnsw (image_embedding vector_cosine_ops);
CREATE OR REPLACE FUNCTION public.match_similar_images(query_embedding vector(512), match_count int DEFAULT 12, min_similarity float DEFAULT 0.2)
RETURNS TABLE (file_id text, name text, topic text, quality text, usage_status text, storage_path text, similarity float)
LANGUAGE sql STABLE AS $$
  SELECT i.file_id, i.name, i.topic, i.quality, i.usage_status, i.storage_path, 1 - (i.image_embedding <=> query_embedding) AS similarity
  FROM public.items i WHERE i.image_embedding IS NOT NULL AND (1 - (i.image_embedding <=> query_embedding)) >= min_similarity
  ORDER BY i.image_embedding <=> query_embedding LIMIT match_count; $$;
CREATE OR REPLACE FUNCTION public.find_similar_to_item(target_file_id text, match_count int DEFAULT 12)
RETURNS TABLE (file_id text, name text, topic text, quality text, usage_status text, storage_path text, similarity float)
LANGUAGE sql STABLE AS $$
  WITH src AS (SELECT image_embedding FROM public.items WHERE file_id = target_file_id AND image_embedding IS NOT NULL)
  SELECT i.file_id, i.name, i.topic, i.quality, i.usage_status, i.storage_path, 1 - (i.image_embedding <=> src.image_embedding) AS similarity
  FROM public.items i, src WHERE i.image_embedding IS NOT NULL AND i.file_id <> target_file_id
  ORDER BY i.image_embedding <=> src.image_embedding LIMIT match_count; $$;
