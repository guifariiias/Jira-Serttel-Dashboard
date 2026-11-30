-- Reinicia a numeração visível do Kanban: SERTTEL-01, SERTTEL-02, ... (ordem de criação).
-- Rode UMA vez no Supabase > SQL Editor. Reversível: o mapeamento antigo -> novo fica em
-- public.kanban_task_key_backup_20261126 e o rollback está em
-- supabase/rollback/20261126_kanban_task_keys_reset_down.sql.
-- Só muda kanban_tasks.task_key (UUIDs, comentários, anexos e tags NÃO são alterados) e reposiciona a
-- sequence para que a próxima tarefa criada receba (total + 1). Inclui tarefas arquivadas.
-- ATENÇÃO: referências externas às chaves antigas (links, mensagens) deixam de bater.

BEGIN;

CREATE TABLE IF NOT EXISTS public.kanban_task_key_backup_20261126 (
  task_id UUID PRIMARY KEY,
  old_key TEXT NOT NULL,
  new_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.kanban_task_key_backup_20261126 ENABLE ROW LEVEL SECURITY; -- sem políticas: só o dono do banco lê

-- Só grava o backup na primeira execução (não sobrescreve o original se rodar de novo).
INSERT INTO public.kanban_task_key_backup_20261126 (task_id, old_key, new_key)
SELECT id, task_key,
       'SERTTEL-' || lpad((row_number() OVER (ORDER BY created_at, id))::TEXT, 2, '0')
  FROM public.kanban_tasks
ON CONFLICT (task_id) DO NOTHING;

-- Duas fases: o índice único não permite que duas linhas passem pela mesma chave ao mesmo tempo.
UPDATE public.kanban_tasks SET task_key = 'TMP-' || id::TEXT;

WITH ordered AS (
  SELECT id, row_number() OVER (ORDER BY created_at, id) AS n
    FROM public.kanban_tasks
)
UPDATE public.kanban_tasks t
   SET task_key = 'SERTTEL-' || lpad(o.n::TEXT, 2, '0')
  FROM ordered o
 WHERE t.id = o.id;

-- Próxima chave = total + 1 (com zero tarefas, recomeça em SERTTEL-01).
DO $$
DECLARE total BIGINT;
BEGIN
  SELECT count(*) INTO total FROM public.kanban_tasks;
  PERFORM setval('public.kanban_task_key_seq', GREATEST(total, 1), total > 0);
END $$;

COMMIT;

-- Conferência: select task_key, title, created_at from public.kanban_tasks order by created_at;
