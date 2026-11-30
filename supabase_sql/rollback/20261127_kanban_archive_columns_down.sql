-- Desfaz 20261127_kanban_archive_columns.sql. Colunas arquivadas são restauradas (e as tarefas arquivadas
-- junto com elas reativadas) ANTES de remover os campos, para nada ficar escondido para sempre.
BEGIN;
UPDATE public.kanban_tasks SET is_archived = FALSE WHERE archived_with_column;
UPDATE public.kanban_columns SET is_archived = FALSE;  -- roda como dono do banco (SQL Editor), ignora RLS

DROP FUNCTION IF EXISTS public.kanban_archive_column(UUID);
DROP FUNCTION IF EXISTS public.kanban_restore_column(UUID);

CREATE OR REPLACE FUNCTION public.kanban_can_see_column(col UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT col IS NULL OR EXISTS (
    SELECT 1 FROM public.kanban_columns c WHERE c.id = col AND (NOT c.is_private OR c.owner_id = auth.uid())
  );
$$;
CREATE OR REPLACE FUNCTION public.kanban_columns_lock_privacy()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.is_private := OLD.is_private; NEW.owner_id := OLD.owner_id; RETURN NEW; END;
$$;

DROP POLICY IF EXISTS kanban_columns_select ON public.kanban_columns;
DROP POLICY IF EXISTS kanban_columns_insert ON public.kanban_columns;
DROP POLICY IF EXISTS kanban_columns_update ON public.kanban_columns;
DROP POLICY IF EXISTS kanban_columns_delete ON public.kanban_columns;
CREATE POLICY kanban_columns_select ON public.kanban_columns FOR SELECT TO authenticated USING (NOT is_private OR owner_id = auth.uid());
CREATE POLICY kanban_columns_insert ON public.kanban_columns FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
CREATE POLICY kanban_columns_update ON public.kanban_columns FOR UPDATE TO authenticated
  USING (NOT is_private OR owner_id = auth.uid()) WITH CHECK (NOT is_private OR owner_id = auth.uid());
CREATE POLICY kanban_columns_delete ON public.kanban_columns FOR DELETE TO authenticated USING (NOT is_private OR owner_id = auth.uid());

ALTER TABLE public.kanban_tasks DROP COLUMN IF EXISTS archived_with_column;
ALTER TABLE public.kanban_columns DROP COLUMN IF EXISTS is_archived, DROP COLUMN IF EXISTS archived_at;
COMMIT;
