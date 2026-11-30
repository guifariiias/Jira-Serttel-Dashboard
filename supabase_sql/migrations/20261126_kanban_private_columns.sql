-- Colunas privadas do Kanban: só a conta que criou enxerga a coluna e tudo que está dentro dela
-- (tarefas, tags da tarefa, comentários, imagens/PDF dos comentários e anexos). Aplicado por RLS no banco,
-- não só na interface. Rode no Supabase > SQL Editor. Idempotente. Reversão:
-- supabase/rollback/20261126_kanban_private_columns_down.sql
-- Colunas existentes continuam públicas (is_private = false). is_private/owner_id não mudam depois de criadas.

BEGIN;

ALTER TABLE public.kanban_columns
  ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid();

CREATE INDEX IF NOT EXISTS kanban_columns_owner_idx ON public.kanban_columns (owner_id) WHERE is_private;

-- Dono e privacidade são imutáveis: ninguém "esconde" uma coluna pública nem toma uma privada.
CREATE OR REPLACE FUNCTION public.kanban_columns_lock_privacy()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.is_private := OLD.is_private;
  NEW.owner_id := OLD.owner_id;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS kanban_columns_lock_privacy ON public.kanban_columns;
CREATE TRIGGER kanban_columns_lock_privacy BEFORE UPDATE ON public.kanban_columns
  FOR EACH ROW EXECUTE FUNCTION public.kanban_columns_lock_privacy();

-- A coluna é visível se for pública ou se quem consulta for o dono.
CREATE OR REPLACE FUNCTION public.kanban_can_see_column(col UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT col IS NULL OR EXISTS (
    SELECT 1 FROM public.kanban_columns c
     WHERE c.id = col AND (NOT c.is_private OR c.owner_id = auth.uid())
  );
$$;
REVOKE ALL ON FUNCTION public.kanban_can_see_column(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.kanban_can_see_column(UUID) TO authenticated;

-- Colunas ---------------------------------------------------------------------
DROP POLICY IF EXISTS kanban_columns_authenticated_all ON public.kanban_columns;
DROP POLICY IF EXISTS kanban_columns_select ON public.kanban_columns;
DROP POLICY IF EXISTS kanban_columns_insert ON public.kanban_columns;
DROP POLICY IF EXISTS kanban_columns_update ON public.kanban_columns;
DROP POLICY IF EXISTS kanban_columns_delete ON public.kanban_columns;
CREATE POLICY kanban_columns_select ON public.kanban_columns FOR SELECT TO authenticated
  USING (NOT is_private OR owner_id = auth.uid());
CREATE POLICY kanban_columns_insert ON public.kanban_columns FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());
CREATE POLICY kanban_columns_update ON public.kanban_columns FOR UPDATE TO authenticated
  USING (NOT is_private OR owner_id = auth.uid()) WITH CHECK (NOT is_private OR owner_id = auth.uid());
CREATE POLICY kanban_columns_delete ON public.kanban_columns FOR DELETE TO authenticated
  USING (NOT is_private OR owner_id = auth.uid());

-- Tarefas: seguem a visibilidade da coluna -----------------------------------------
DROP POLICY IF EXISTS kanban_tasks_authenticated_all ON public.kanban_tasks;
DROP POLICY IF EXISTS kanban_tasks_visible_column ON public.kanban_tasks;
CREATE POLICY kanban_tasks_visible_column ON public.kanban_tasks FOR ALL TO authenticated
  USING (public.kanban_can_see_column(column_id))
  WITH CHECK (public.kanban_can_see_column(column_id));

-- Tags da tarefa: seguem a tarefa (a subconsulta já passa pela RLS de kanban_tasks)
DROP POLICY IF EXISTS kanban_task_tags_authenticated_all ON public.kanban_task_tags;
DROP POLICY IF EXISTS kanban_task_tags_visible_task ON public.kanban_task_tags;
CREATE POLICY kanban_task_tags_visible_task ON public.kanban_task_tags FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.kanban_tasks t WHERE t.id = task_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.kanban_tasks t WHERE t.id = task_id));

-- Comentários ----------------------------------------------------------------------
DROP POLICY IF EXISTS kanban_comments_authenticated_select ON public.kanban_comments;
DROP POLICY IF EXISTS kanban_comments_authenticated_insert ON public.kanban_comments;
CREATE POLICY kanban_comments_authenticated_select ON public.kanban_comments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.kanban_tasks t WHERE t.id = task_id));
CREATE POLICY kanban_comments_authenticated_insert ON public.kanban_comments FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.kanban_tasks t WHERE t.id = task_id));

-- Imagens/PDF dos comentários: seguem o comentário (que segue a tarefa)
DROP POLICY IF EXISTS kanban_comment_images_authenticated_select ON public.kanban_comment_images;
CREATE POLICY kanban_comment_images_authenticated_select ON public.kanban_comment_images FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.kanban_comments c WHERE c.id = comment_id));

-- Anexos da tarefa
DROP POLICY IF EXISTS kanban_task_attachments_authenticated_select ON public.kanban_task_attachments;
DROP POLICY IF EXISTS kanban_task_attachments_authenticated_insert ON public.kanban_task_attachments;
DROP POLICY IF EXISTS kanban_task_attachments_authenticated_delete ON public.kanban_task_attachments;
CREATE POLICY kanban_task_attachments_authenticated_select ON public.kanban_task_attachments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.kanban_tasks t WHERE t.id = task_id));
CREATE POLICY kanban_task_attachments_authenticated_insert ON public.kanban_task_attachments FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.kanban_tasks t WHERE t.id = task_id));
CREATE POLICY kanban_task_attachments_authenticated_delete ON public.kanban_task_attachments FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.kanban_tasks t WHERE t.id = task_id));

-- Arquivos no Storage: as políticas de storage.objects já exigem uma tarefa visível
-- (EXISTS em public.kanban_tasks, sujeito à RLS acima), então herdam a privacidade.

COMMIT;
