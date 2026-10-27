-- Referência opcional entre tarefas do Kanban e chamados do Jira (preparação — nada é preenchido ainda).
-- Incremental e não destrutivo: só ADICIONA colunas anuláveis e índices. task_key e os IDs atuais NÃO mudam.
-- Equivalência verificada: kanban_tasks.task_key é gerado internamente (kanban_next_task_key) e não
-- guarda o ID externo; por isso são criadas colunas próprias. O dashboard não precisa de coluna nova:
-- o campo `chave` dos chamados (ex.: TOTSVC-7312) já é a chave do Jira.
-- Reversão: supabase/rollback/20261026_kanban_tasks_jira_reference_down.sql (fora de migrations/ de propósito).

ALTER TABLE public.kanban_tasks
  ADD COLUMN IF NOT EXISTS jira_issue_id  TEXT,
  ADD COLUMN IF NOT EXISTS jira_key       TEXT,
  ADD COLUMN IF NOT EXISTS jira_synced_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS kanban_tasks_jira_issue_id_uq
  ON public.kanban_tasks (jira_issue_id) WHERE jira_issue_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS kanban_tasks_jira_key_idx
  ON public.kanban_tasks (jira_key) WHERE jira_key IS NOT NULL;

COMMENT ON COLUMN public.kanban_tasks.jira_issue_id  IS 'ID numérico do chamado no Jira (externo). NULL = tarefa local.';
COMMENT ON COLUMN public.kanban_tasks.jira_key       IS 'Chave do chamado no Jira (ex.: TOTSVC-1234). NULL = tarefa local.';
COMMENT ON COLUMN public.kanban_tasks.jira_synced_at IS 'Última sincronização com o Jira.';
