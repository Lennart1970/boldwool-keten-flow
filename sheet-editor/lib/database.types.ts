export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      items: {
        Row: {
          category: string;
          content_sha256: string | null;
          created_at: string;
          dirty: boolean;
          file_id: string;
          has_people: string;
          image_embedding: string | null;
          image_embedding_model: string | null;
          local_updated_at: string | null;
          low_res_generated_at: string | null;
          low_res_mime_type: string | null;
          low_res_path: string | null;
          low_res_size_bytes: number | null;
          mime_type: string;
          modified_date: string;
          name: string;
          orientation: string;
          original_folder: string;
          original_path: string;
          preview_path: string | null;
          quality: string;
          search_vector: unknown;
          semsim_group: string | null;
          size_bytes: string;
          status: string | null;
          storage_bucket: string | null;
          storage_error: string | null;
          storage_mime_type: string | null;
          storage_path: string | null;
          storage_size_bytes: number | null;
          storage_synced_at: string | null;
          summary: string;
          synced_at: string | null;
          tags: string;
          topic: string;
          url: string;
          usage_status: string;
          wool: string;
        };
        Insert: {
          category?: string;
          content_sha256?: string | null;
          created_at?: string;
          dirty?: boolean;
          file_id: string;
          has_people?: string;
          image_embedding?: string | null;
          image_embedding_model?: string | null;
          local_updated_at?: string | null;
          low_res_generated_at?: string | null;
          low_res_mime_type?: string | null;
          low_res_path?: string | null;
          low_res_size_bytes?: number | null;
          mime_type?: string;
          modified_date?: string;
          name?: string;
          orientation?: string;
          original_folder?: string;
          original_path?: string;
          preview_path?: string | null;
          quality?: string;
          search_vector?: never;
          semsim_group?: string | null;
          size_bytes?: string;
          status?: string | null;
          storage_bucket?: string | null;
          storage_error?: string | null;
          storage_mime_type?: string | null;
          storage_path?: string | null;
          storage_size_bytes?: number | null;
          storage_synced_at?: string | null;
          summary?: string;
          synced_at?: string | null;
          tags?: string;
          topic?: string;
          url?: string;
          usage_status?: string;
          wool?: string;
        };
        Update: {
          category?: string;
          content_sha256?: string | null;
          created_at?: string;
          dirty?: boolean;
          file_id?: string;
          has_people?: string;
          image_embedding?: string | null;
          image_embedding_model?: string | null;
          local_updated_at?: string | null;
          low_res_generated_at?: string | null;
          low_res_mime_type?: string | null;
          low_res_path?: string | null;
          low_res_size_bytes?: number | null;
          mime_type?: string;
          modified_date?: string;
          name?: string;
          orientation?: string;
          original_folder?: string;
          original_path?: string;
          preview_path?: string | null;
          quality?: string;
          search_vector?: never;
          semsim_group?: string | null;
          size_bytes?: string;
          status?: string | null;
          storage_bucket?: string | null;
          storage_error?: string | null;
          storage_mime_type?: string | null;
          storage_path?: string | null;
          storage_size_bytes?: number | null;
          storage_synced_at?: string | null;
          summary?: string;
          synced_at?: string | null;
          tags?: string;
          topic?: string;
          url?: string;
          usage_status?: string;
          wool?: string;
        };
        Relationships: [];
      };
      previews: {
        Row: {
          bytes: string;
          file_id: string;
          mime_type: string;
          updated_at: string;
        };
        Insert: {
          bytes: string;
          file_id: string;
          mime_type: string;
          updated_at?: string;
        };
        Update: {
          bytes?: string;
          file_id?: string;
          mime_type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "previews_file_id_fkey";
            columns: ["file_id"];
            isOneToOne: true;
            referencedRelation: "items";
            referencedColumns: ["file_id"];
          },
        ];
      };
      documents: {
        Row: {
          content: string;
          content_tsv: unknown;
          deleted: boolean;
          drive_modified_at: string | null;
          file_id: string;
          modified_date: string | null;
          name: string;
          original_folder: string;
          original_path: string;
          storage_path: string;
          summary: string;
          tags: string;
          topic: string;
          updated_at: string;
          url: string;
          usage_status: string;
          word_count: number;
        };
        Insert: {
          content?: string;
          content_tsv?: never;
          deleted?: boolean;
          drive_modified_at?: string | null;
          file_id: string;
          modified_date?: string | null;
          name?: string;
          original_folder?: string;
          original_path?: string;
          storage_path?: string;
          summary?: string;
          tags?: string;
          topic?: string;
          updated_at?: string;
          url?: string;
          usage_status?: string;
          word_count?: number;
        };
        Update: {
          content?: string;
          content_tsv?: never;
          deleted?: boolean;
          drive_modified_at?: string | null;
          file_id?: string;
          modified_date?: string | null;
          name?: string;
          original_folder?: string;
          original_path?: string;
          storage_path?: string;
          summary?: string;
          tags?: string;
          topic?: string;
          updated_at?: string;
          url?: string;
          usage_status?: string;
          word_count?: number;
        };
        Relationships: [];
      };
      settings: {
        Row: {
          key: string;
          value: string;
        };
        Insert: {
          key: string;
          value?: string;
        };
        Update: {
          key?: string;
          value?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      find_similar_to_item: {
        Args: { match_count?: number; target_file_id: string };
        Returns: {
          file_id: string;
          name: string;
          quality: string;
          similarity: number;
          storage_path: string;
          topic: string;
          usage_status: string;
        }[];
      };
      match_similar_images: {
        Args: {
          match_count?: number;
          min_similarity?: number;
          query_embedding: string;
        };
        Returns: {
          file_id: string;
          name: string;
          quality: string;
          similarity: number;
          storage_path: string;
          topic: string;
          usage_status: string;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type ItemRow = Database["public"]["Tables"]["items"]["Row"];
export type SimilarImageMatch =
  Database["public"]["Functions"]["find_similar_to_item"]["Returns"][number];
