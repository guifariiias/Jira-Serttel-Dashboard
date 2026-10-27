-- Reverte 20261026_kanban_tasks_jira_reference.sql. Remove apenas as colunas/índices adicionados por ela.
-- Antes da integração real essas colunas estão vazias; após ativá-la, exporte-as antes de reverter.
DROP INDEX IF EXISTS public.kanban_tasks_jira_key_idx;
DROP INDEX IF EXISTS public.kanban_tasks_jira_issue_id_uq;
ALTER TABLE public.kanban_tasks
  DROP COLUMN IF EXISTS jira_synced_at,
  DROP COLUMN IF EXISTS jira_key,
  DROP COLUMN IF EXISTS jira_issue_id;
