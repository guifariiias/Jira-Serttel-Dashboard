-- Arquivar colunas do Kanban. Rode DEPOIS de 20261126_kanban_private_columns.sql (SQL Editor). Idempotente.
-- Reversão: supabase/rollback/20261127_kanban_archive_columns_down.sql
--
-- • Arquivar uma coluna arquiva, na mesma transação, todas as tarefas ativas dela.
-- • Coluna arquivada + as tarefas dela ficam visíveis SÓ para quem criou a coluna (RLS no banco).
-- • Restaurar devolve a coluna ao fim do quadro e reativa só as tarefas arquivadas junto com ela
--   (tarefas que já estavam arquivadas antes continuam arquivadas).
-- • Colunas antigas (sem dono) são "adotadas" por quem as arquivar; passam a ser dessa pessoa.

BEGIN;

ALTER TABLE public.kanban_columns
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE public.kanban_tasks
  ADD COLUMN IF NOT EXISTS archived_with_column BOOLEAN NOT NULL DEFAULT FALSE;

-- is_private continua imutável; owner_id só pode ser preenchido (uma vez) quando está vazio.
CREATE OR REPLACE FUNCTION public.kanban_columns_lock_privacy()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.is_private := OLD.is_private;
  IF NOT (OLD.owner_id IS NULL AND NEW.owner_id = auth.uid()) THEN
    NEW.owner_id := OLD.owner_id;
  END IF;
  RETURN NEW;
END;
$$;

-- Visível = (pública e não arquivada) ou sua.
CREATE OR REPLACE FUNCTION public.kanban_can_see_column(col UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT col IS NULL OR EXISTS (
    SELECT 1 FROM public.kanban_columns c
     WHERE c.id = col AND ((NOT c.is_private AND NOT c.is_archived) OR c.owner_id = auth.uid())
  );
$$;
REVOKE ALL ON FUNCTION public.kanban_can_see_column(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.kanban_can_see_column(UUID) TO authenticated;

DROP POLICY IF EXISTS kanban_columns_select ON public.kanban_columns;
DROP POLICY IF EXISTS kanban_columns_insert ON public.kanban_columns;
DROP POLICY IF EXISTS kanban_columns_update ON public.kanban_columns;
DROP POLICY IF EXISTS kanban_columns_delete ON public.kanban_columns;
CREATE POLICY kanban_columns_select ON public.kanban_columns FOR SELECT TO authenticated
  USING ((NOT is_private AND NOT is_archived) OR owner_id = auth.uid());
CREATE POLICY kanban_columns_insert ON public.kanban_columns FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid() AND NOT is_archived);
CREATE POLICY kanban_columns_update ON public.kanban_columns FOR UPDATE TO authenticated
  USING ((NOT is_private AND NOT is_archived) OR owner_id = auth.uid())
  WITH CHECK ((NOT is_private AND NOT is_archived) OR owner_id = auth.uid());
CREATE POLICY kanban_columns_delete ON public.kanban_columns FOR DELETE TO authenticated
  USING ((NOT is_private AND NOT is_archived) OR owner_id = auth.uid());

-- Tarefas, tags, comentários e anexos já herdam a visibilidade via kanban_can_see_column (migração anterior).

CREATE OR REPLACE FUNCTION public.kanban_archive_column(col_id UUID)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE c public.kanban_columns%ROWTYPE;
BEGIN
  SELECT * INTO c FROM public.kanban_columns WHERE id = col_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Coluna não encontrada'; END IF;
  IF c.is_archived THEN RETURN; END IF;
  IF c.owner_id IS NOT NULL AND c.owner_id <> auth.uid() THEN
    RAISE EXCEPTION 'Só quem criou a coluna pode arquivá-la';
  END IF;
  -- tarefas primeiro (a coluna ainda está visível); depois a coluna
  UPDATE public.kanban_tasks SET is_archived = TRUE, archived_with_column = TRUE
   WHERE column_id = col_id AND NOT is_archived;
  UPDATE public.kanban_columns
     SET is_archived = TRUE, archived_at = NOW(), owner_id = COALESCE(owner_id, auth.uid())
   WHERE id = col_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.kanban_restore_column(col_id UUID)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE c public.kanban_columns%ROWTYPE;
BEGIN
  SELECT * INTO c FROM public.kanban_columns WHERE id = col_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Coluna não encontrada'; END IF;
  IF c.owner_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Só quem criou a coluna pode restaurá-la';
  END IF;
  UPDATE public.kanban_columns
     SET is_archived = FALSE, archived_at = NULL,
         position = (SELECT COALESCE(MAX(position), -1) + 1 FROM public.kanban_columns WHERE NOT is_archived)
   WHERE id = col_id;
  UPDATE public.kanban_tasks SET is_archived = FALSE, archived_with_column = FALSE
   WHERE column_id = col_id AND archived_with_column;
END;
$$;
GRANT EXECUTE ON FUNCTION public.kanban_archive_column(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.kanban_restore_column(UUID) TO authenticated;

COMMIT;
