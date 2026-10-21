-- Gera novas chaves visíveis do Kanban com uma sequence e sincroniza tags de status
-- na mesma transação que move as tarefas entre colunas.
-- Chaves antigas (por exemplo, TOTSVC-1001) são mantidas para preservar referências
-- externas. UUIDs internos, comentários e anexos não são alterados.

CREATE SEQUENCE IF NOT EXISTS public.kanban_task_key_seq START WITH 1;
GRANT USAGE, SELECT ON SEQUENCE public.kanban_task_key_seq TO authenticated;

CREATE OR REPLACE FUNCTION public.kanban_next_task_key()
RETURNS TEXT LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  next_number BIGINT;
BEGIN
  next_number := nextval('public.kanban_task_key_seq');
  RETURN 'SERTTEL-' || CASE
    WHEN next_number < 10 THEN '0' || next_number::TEXT
    ELSE next_number::TEXT
  END;
END;
$$;
GRANT EXECUTE ON FUNCTION public.kanban_next_task_key() TO authenticated;

ALTER TABLE public.kanban_tasks
  ALTER COLUMN task_key SET DEFAULT public.kanban_next_task_key();

DO $$
DECLARE
  max_key BIGINT;
  sequence_last BIGINT;
  sequence_called BOOLEAN;
BEGIN
  SELECT COALESCE(MAX(substring(task_key FROM '^SERTTEL-([0-9]+)$')::BIGINT), 0)
    INTO max_key
    FROM public.kanban_tasks;
  SELECT last_value, is_called INTO sequence_last, sequence_called
    FROM public.kanban_task_key_seq;
  IF max_key > 0 AND (NOT sequence_called OR sequence_last < max_key) THEN
    PERFORM setval('public.kanban_task_key_seq', max_key, TRUE);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.kanban_move_tasks(items JSONB)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  item JSONB;
  task_uuid UUID;
  target_column UUID;
  target_position INT;
  status_tag UUID;
  status_tags UUID[];
BEGIN
  FOR item IN SELECT value FROM jsonb_array_elements(items) LOOP
    task_uuid := (item->>'id')::UUID;
    target_column := (item->>'column_id')::UUID;
    target_position := (item->>'position')::INT;

    UPDATE public.kanban_tasks
       SET column_id = target_column, position = target_position
     WHERE id = task_uuid;

    IF item ? 'status_tag_ids' THEN
      SELECT COALESCE(array_agg(value::UUID), ARRAY[]::UUID[])
        INTO status_tags
        FROM jsonb_array_elements_text(item->'status_tag_ids') AS tags(value);

      DELETE FROM public.kanban_task_tags
       WHERE task_id = task_uuid AND tag_id = ANY(status_tags);

      status_tag := NULLIF(item->>'status_tag_id', '')::UUID;
      IF status_tag IS NOT NULL THEN
        INSERT INTO public.kanban_task_tags (task_id, tag_id)
        VALUES (task_uuid, status_tag)
        ON CONFLICT (task_id, tag_id) DO NOTHING;
      END IF;
    END IF;
  END LOOP;
END;
$$;
