-- Desfaz 20261126_kanban_task_keys_reset.sql: devolve as chaves antigas das tarefas que ainda existem
-- e reposiciona a sequence para o maior número já usado. Tarefas criadas depois do reset mantêm a
-- chave atual (SERTTEL-nn); se ela colidir com uma chave antiga restaurada, o UPDATE falha e nada muda.
BEGIN;
UPDATE public.kanban_tasks SET task_key = 'TMP-' || id::TEXT
 WHERE id IN (SELECT task_id FROM public.kanban_task_key_backup_20261126);

UPDATE public.kanban_tasks t
   SET task_key = b.old_key
  FROM public.kanban_task_key_backup_20261126 b
 WHERE t.id = b.task_id;

DO $$
DECLARE max_key BIGINT;
BEGIN
  SELECT COALESCE(MAX(substring(task_key FROM '^SERTTEL-([0-9]+)$')::BIGINT), 0)
    INTO max_key FROM public.kanban_tasks;
  PERFORM setval('public.kanban_task_key_seq', GREATEST(max_key, 1), max_key > 0);
END $$;
COMMIT;
-- Depois de conferir, a tabela de backup pode ser apagada: drop table public.kanban_task_key_backup_20261126;
