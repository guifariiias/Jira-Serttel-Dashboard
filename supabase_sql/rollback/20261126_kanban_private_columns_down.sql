-- Desfaz 20261126_kanban_private_columns.sql e volta às políticas abertas a qualquer usuário logado.
-- ATENÇÃO: colunas que eram privadas passam a aparecer para todos. Se preferir manter o conteúdo
-- escondido, apague ou mova essas colunas antes de rodar.
BEGIN;
DROP POLICY IF EXISTS kanban_columns_select ON public.kanban_columns;
DROP POLICY IF EXISTS kanban_columns_insert ON public.kanban_columns;
DROP POLICY IF EXISTS kanban_columns_update ON public.kanban_columns;
DROP POLICY IF EXISTS kanban_columns_delete ON public.kanban_columns;
CREATE POLICY kanban_columns_authenticated_all ON public.kanban_columns FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS kanban_tasks_visible_column ON public.kanban_tasks;
CREATE POLICY kanban_tasks_authenticated_all ON public.kanban_tasks FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS kanban_task_tags_visible_task ON public.kanban_task_tags;
CREATE POLICY kanban_task_tags_authenticated_all ON public.kanban_task_tags FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS kanban_comments_authenticated_select ON public.kanban_comments;
DROP POLICY IF EXISTS kanban_comments_authenticated_insert ON public.kanban_comments;
CREATE POLICY kanban_comments_authenticated_select ON public.kanban_comments FOR SELECT TO authenticated USING (true);
CREATE POLICY kanban_comments_authenticated_insert ON public.kanban_comments FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS kanban_comment_images_authenticated_select ON public.kanban_comment_images;
CREATE POLICY kanban_comment_images_authenticated_select ON public.kanban_comment_images FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS kanban_task_attachments_authenticated_select ON public.kanban_task_attachments;
DROP POLICY IF EXISTS kanban_task_attachments_authenticated_insert ON public.kanban_task_attachments;
DROP POLICY IF EXISTS kanban_task_attachments_authenticated_delete ON public.kanban_task_attachments;
CREATE POLICY kanban_task_attachments_authenticated_select ON public.kanban_task_attachments FOR SELECT TO authenticated USING (true);
CREATE POLICY kanban_task_attachments_authenticated_insert ON public.kanban_task_attachments FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY kanban_task_attachments_authenticated_delete ON public.kanban_task_attachments FOR DELETE TO authenticated USING (true);

DROP TRIGGER IF EXISTS kanban_columns_lock_privacy ON public.kanban_columns;
DROP FUNCTION IF EXISTS public.kanban_columns_lock_privacy();
DROP FUNCTION IF EXISTS public.kanban_can_see_column(UUID);
DROP INDEX IF EXISTS public.kanban_columns_owner_idx;
ALTER TABLE public.kanban_columns DROP COLUMN IF EXISTS is_private, DROP COLUMN IF EXISTS owner_id;
COMMIT;
