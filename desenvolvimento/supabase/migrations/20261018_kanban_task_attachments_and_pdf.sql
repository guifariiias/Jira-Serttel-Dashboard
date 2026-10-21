-- Anexos diretos nas tarefas (imagens + PDF) e suporte a PDF nos comentários.
-- Execute depois de kanban_schema.sql e kanban_comments.sql. É idempotente.
--
-- • Tabela kanban_task_attachments + bucket privado "kanban-task-attachments" (URLs assinadas).
-- • Limites: imagens (JPEG/PNG/GIF/WebP) até 5 MB; PDF até 10 MB (o front valida cada tipo).
-- • Comentários: kanban_comment_images passa a aceitar application/pdf (até 10 MB).
-- • O contador de anexos do cartão (clipe) é calculado no front:
--   anexos da tarefa + arquivos anexados nos comentários dela.

-- 1. Anexos da tarefa -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.kanban_task_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES public.kanban_tasks(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  file_name TEXT NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 255),
  storage_path TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf')),
  byte_size BIGINT NOT NULL CHECK (byte_size BETWEEN 1 AND 10485760),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS kanban_task_attachments_task_idx
  ON public.kanban_task_attachments (task_id, created_at);

ALTER TABLE public.kanban_task_attachments ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'kanban_task_attachments'
                  AND policyname = 'kanban_task_attachments_authenticated_select') THEN
    CREATE POLICY kanban_task_attachments_authenticated_select
      ON public.kanban_task_attachments FOR SELECT TO authenticated USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'kanban_task_attachments'
                  AND policyname = 'kanban_task_attachments_authenticated_insert') THEN
    CREATE POLICY kanban_task_attachments_authenticated_insert
      ON public.kanban_task_attachments FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
  END IF;
  -- Qualquer pessoa logada pode remover anexos de tarefa (mesma regra de editar/excluir tarefas do quadro).
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'kanban_task_attachments'
                  AND policyname = 'kanban_task_attachments_authenticated_delete') THEN
    CREATE POLICY kanban_task_attachments_authenticated_delete
      ON public.kanban_task_attachments FOR DELETE TO authenticated USING (true);
  END IF;
END;
$$;

-- 2. Bucket privado dos anexos da tarefa -------------------------------------
-- Caminho dos arquivos: <task UUID>/<anexo UUID>.<extensão>
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'kanban-task-attachments', 'kanban-task-attachments', false, 10485760,
  ARRAY['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf']::TEXT[]
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = 10485760,
      allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf']::TEXT[];

DROP POLICY IF EXISTS kanban_task_attachments_storage_select ON storage.objects;
CREATE POLICY kanban_task_attachments_storage_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'kanban-task-attachments'
    AND EXISTS (SELECT 1 FROM public.kanban_tasks t WHERE t.id::TEXT = (storage.foldername(name))[1])
  );

DROP POLICY IF EXISTS kanban_task_attachments_storage_insert ON storage.objects;
CREATE POLICY kanban_task_attachments_storage_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'kanban-task-attachments'
    AND EXISTS (SELECT 1 FROM public.kanban_tasks t WHERE t.id::TEXT = (storage.foldername(name))[1])
  );

DROP POLICY IF EXISTS kanban_task_attachments_storage_delete ON storage.objects;
CREATE POLICY kanban_task_attachments_storage_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'kanban-task-attachments');

-- 3. PDF nos comentários -------------------------------------------------------
ALTER TABLE public.kanban_comment_images DROP CONSTRAINT IF EXISTS kanban_comment_images_mime_type_check;
ALTER TABLE public.kanban_comment_images
  ADD CONSTRAINT kanban_comment_images_mime_type_check
  CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'));

ALTER TABLE public.kanban_comment_images DROP CONSTRAINT IF EXISTS kanban_comment_images_byte_size_check;
ALTER TABLE public.kanban_comment_images
  ADD CONSTRAINT kanban_comment_images_byte_size_check
  CHECK (byte_size BETWEEN 1 AND 10485760);

UPDATE storage.buckets
   SET file_size_limit = 10485760,
       allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf']::TEXT[]
 WHERE id = 'kanban-comment-images';

-- 4. Realtime ------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
                  AND schemaname = 'public' AND tablename = 'kanban_task_attachments') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.kanban_task_attachments;
  END IF;
END;
$$;
