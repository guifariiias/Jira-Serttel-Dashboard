-- Adicione comentarios e imagens ao Kanban existente.
-- Execute este script depois de kanban_schema.sql; ele nao recria nem apaga
-- colunas, tags ou tarefas existentes. Em ambientes existentes, aplique tambem
-- migrations/20261017_kanban_comment_image_ownership.sql.

CREATE TABLE IF NOT EXISTS public.kanban_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES public.kanban_tasks(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  author_name TEXT NOT NULL CHECK (char_length(author_name) BETWEEN 1 AND 120),
  content TEXT NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.kanban_comment_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id UUID NOT NULL REFERENCES public.kanban_comments(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/gif', 'image/webp')),
  byte_size BIGINT NOT NULL CHECK (byte_size BETWEEN 1 AND 5242880),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS kanban_comments_task_created_idx
  ON public.kanban_comments (task_id, created_at);
CREATE INDEX IF NOT EXISTS kanban_comment_images_comment_idx
  ON public.kanban_comment_images (comment_id);

CREATE OR REPLACE FUNCTION public.kanban_sync_comment_count()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF pg_trigger_depth() = 1 THEN
      UPDATE public.kanban_tasks
         SET comments_count = GREATEST(0, COALESCE(comments_count, 0) - 1)
       WHERE id = OLD.task_id;
    END IF;
    RETURN OLD;
  END IF;

  UPDATE public.kanban_tasks
     SET comments_count = COALESCE(comments_count, 0) + 1
   WHERE id = NEW.task_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS kanban_comments_sync_count ON public.kanban_comments;
CREATE TRIGGER kanban_comments_sync_count
AFTER INSERT OR DELETE ON public.kanban_comments
FOR EACH ROW EXECUTE FUNCTION public.kanban_sync_comment_count();

ALTER TABLE public.kanban_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kanban_comment_images ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'kanban_comments'
       AND policyname = 'kanban_comments_authenticated_select'
  ) THEN
    CREATE POLICY kanban_comments_authenticated_select
      ON public.kanban_comments FOR SELECT TO authenticated USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'kanban_comments'
       AND policyname = 'kanban_comments_authenticated_insert'
  ) THEN
    CREATE POLICY kanban_comments_authenticated_insert
      ON public.kanban_comments FOR INSERT TO authenticated
      WITH CHECK (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'kanban_comments'
       AND policyname = 'kanban_comments_authenticated_delete_own'
  ) THEN
    CREATE POLICY kanban_comments_authenticated_delete_own
      ON public.kanban_comments FOR DELETE TO authenticated
      USING (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'kanban_comment_images'
       AND policyname = 'kanban_comment_images_authenticated_select'
  ) THEN
    CREATE POLICY kanban_comment_images_authenticated_select
      ON public.kanban_comment_images FOR SELECT TO authenticated USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'kanban_comment_images'
       AND policyname = 'kanban_comment_images_authenticated_insert'
  ) THEN
    CREATE POLICY kanban_comment_images_authenticated_insert
      ON public.kanban_comment_images FOR INSERT TO authenticated
      WITH CHECK (
        EXISTS (
          SELECT 1
            FROM public.kanban_comments c
           WHERE c.id = comment_id AND c.user_id = auth.uid()
        )
      );
  END IF;
END;
$$;

-- Bucket privado; as imagens so podem ser acessadas por URLs assinadas.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'kanban-comment-images',
  'kanban-comment-images',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/gif', 'image/webp']::TEXT[]
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = 5242880,
      allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/gif', 'image/webp']::TEXT[];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'storage' AND tablename = 'objects'
       AND policyname = 'kanban_comment_images_authenticated_select'
  ) THEN
    CREATE POLICY kanban_comment_images_authenticated_select
      ON storage.objects FOR SELECT TO authenticated
      USING (
        bucket_id = 'kanban-comment-images'
        AND EXISTS (
          SELECT 1 FROM public.kanban_tasks t
           WHERE t.id::TEXT = (storage.foldername(name))[1]
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'storage' AND tablename = 'objects'
       AND policyname = 'kanban_comment_images_authenticated_insert'
  ) THEN
    CREATE POLICY kanban_comment_images_authenticated_insert
      ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'kanban-comment-images'
        AND EXISTS (
          SELECT 1 FROM public.kanban_comments c
           WHERE c.id::TEXT = (storage.foldername(name))[2]
             AND c.task_id::TEXT = (storage.foldername(name))[1]
             AND c.user_id = auth.uid()
        )
      );
  END IF;

END;
$$;

DROP POLICY IF EXISTS kanban_comment_images_authenticated_delete ON storage.objects;
DROP POLICY IF EXISTS kanban_comment_images_authenticated_insert ON storage.objects;
CREATE POLICY kanban_comment_images_authenticated_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'kanban-comment-images'
    AND EXISTS (
      SELECT 1 FROM public.kanban_comments c
       WHERE c.id::TEXT = (storage.foldername(name))[2]
         AND c.task_id::TEXT = (storage.foldername(name))[1]
         AND c.user_id = auth.uid()
    )
  );

CREATE POLICY kanban_comment_images_authenticated_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'kanban-comment-images'
    AND EXISTS (
      SELECT 1 FROM public.kanban_comments c
       WHERE c.id::TEXT = (storage.foldername(name))[2]
         AND c.task_id::TEXT = (storage.foldername(name))[1]
         AND c.user_id = auth.uid()
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
       AND tablename = 'kanban_comments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.kanban_comments;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
       AND tablename = 'kanban_comment_images'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.kanban_comment_images;
  END IF;
END;
$$;
