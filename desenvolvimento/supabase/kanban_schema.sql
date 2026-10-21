-- =========================================================================
-- Quadro Kanban — schema Supabase (Serttel Jira)
-- Cole este arquivo inteiro em Supabase > SQL Editor > New query > Run.
-- É idempotente: pode ser executado mais de uma vez sem duplicar dados.
-- =========================================================================

-- 1. Colunas do Kanban ----------------------------------------------------
CREATE TABLE IF NOT EXISTS kanban_columns (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  title TEXT NOT NULL,
  position INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Tags / badges de status ---------------------------------------------
-- color: hex no formato #RRGGBB (o front ignora outros formatos e usa cinza).
CREATE TABLE IF NOT EXISTS kanban_tags (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#6B7280',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. Tarefas / chamados ---------------------------------------------------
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

CREATE TABLE IF NOT EXISTS kanban_tasks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  task_key TEXT NOT NULL DEFAULT public.kanban_next_task_key(),
  title TEXT NOT NULL,
  description TEXT,
  column_id UUID REFERENCES kanban_columns(id) ON DELETE CASCADE,
  sector TEXT NOT NULL,
  priority TEXT CHECK (priority IN ('Baixa', 'Média', 'Alta', 'Crítica')) DEFAULT 'Média',
  assignee_name TEXT,
  assignee_avatar TEXT,
  comments_count INT DEFAULT 0,
  attachments_count INT DEFAULT 0,
  is_archived BOOLEAN DEFAULT FALSE,
  position INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.kanban_tasks
  ALTER COLUMN task_key SET DEFAULT public.kanban_next_task_key();

-- 4. Relação tarefa x tags (N:N) ------------------------------------------
CREATE TABLE IF NOT EXISTS kanban_task_tags (
  task_id UUID REFERENCES kanban_tasks(id) ON DELETE CASCADE,
  tag_id UUID REFERENCES kanban_tags(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, tag_id)
);

-- Índices -------------------------------------------------------------------
-- A sequence gera task_key sem colisões mesmo quando usuários criam tarefas simultaneamente.
CREATE UNIQUE INDEX IF NOT EXISTS kanban_tasks_task_key_uq ON kanban_tasks (task_key);
CREATE INDEX IF NOT EXISTS kanban_tasks_column_idx ON kanban_tasks (column_id, is_archived, position);
CREATE INDEX IF NOT EXISTS kanban_task_tags_tag_idx ON kanban_task_tags (tag_id);

-- Funções usadas pelo front (reordenação atômica) ---------------------------
-- SECURITY INVOKER (padrão): as políticas de RLS abaixo continuam valendo.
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

CREATE OR REPLACE FUNCTION kanban_reorder_columns(ids UUID[])
RETURNS VOID LANGUAGE sql AS $$
  UPDATE kanban_columns c
     SET position = o.ord - 1
    FROM unnest(ids) WITH ORDINALITY AS o(id, ord)
   WHERE c.id = o.id;
$$;

-- Row Level Security: só usuários logados (Supabase Auth) leem/escrevem -----
ALTER TABLE kanban_columns   ENABLE ROW LEVEL SECURITY;
ALTER TABLE kanban_tags      ENABLE ROW LEVEL SECURITY;
ALTER TABLE kanban_tasks     ENABLE ROW LEVEL SECURITY;
ALTER TABLE kanban_task_tags ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['kanban_columns','kanban_tags','kanban_tasks','kanban_task_tags'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = t || '_authenticated_all') THEN
      EXECUTE format('CREATE POLICY %I ON %I FOR ALL TO authenticated USING (true) WITH CHECK (true)', t || '_authenticated_all', t);
    END IF;
  END LOOP;
END $$;

-- Realtime ---------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['kanban_columns','kanban_tags','kanban_tasks','kanban_task_tags'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %I', t);
    END IF;
  END LOOP;
END $$;

-- Dados iniciais (só rodam se o quadro ainda estiver vazio) -------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM kanban_columns) THEN
    INSERT INTO kanban_columns (title, position) VALUES
      ('Backlog', 0),
      ('A Fazer', 1),
      ('Em Progresso', 2),
      ('Concluído', 3);

    INSERT INTO kanban_tags (name, color) VALUES
      ('Em andamento', '#E6903A'),
      ('Em testes',    '#6366F1'),
      ('Concluído',    '#17A35F'),
      ('Bloqueado',    '#E5484D');

    INSERT INTO kanban_tasks (task_key, title, column_id, sector, priority, assignee_name, comments_count, attachments_count, position)
    SELECT v.task_key, v.title, c.id, v.sector, v.priority, v.assignee_name, v.comments_count, v.attachments_count, v.position
      FROM (VALUES
        ('SERTTEL-01', 'Ajustar layout da sidebar', 'Backlog', 'Suporte', 'Baixa', 'João', 1, 0, 0),
        ('SERTTEL-02', 'Implementar nova página Kanban', 'Backlog', 'Desenvolvimento', 'Alta', 'Maria', 2, 1, 1),
        ('SERTTEL-03', 'Mapear permissões de acesso por setor', 'Backlog', 'Suporte', 'Média', 'Ana', 0, 0, 2),
        ('SERTTEL-04', 'Documentar fluxo de importação de meses', 'Backlog', 'Desenvolvimento', 'Baixa', 'Pedro', 3, 2, 3),
        ('SERTTEL-05', 'Revisar design do card', 'A Fazer', 'Design', 'Média', 'Carlos', 3, 2, 0),
        ('SERTTEL-06', 'Validar fluxo de usuários', 'A Fazer', 'UX', 'Alta', 'Ana', 4, 1, 1),
        ('SERTTEL-07', 'Padronizar mensagens de erro do login', 'A Fazer', 'Desenvolvimento', 'Média', 'Luísa', 1, 0, 2),
        ('SERTTEL-08', 'Desenvolver backend do Kanban', 'Em Progresso', 'Engenharia', 'Crítica', 'Pedro', 5, 1, 0),
        ('SERTTEL-09', 'Testes de carga da nova página', 'Em Progresso', 'QA', 'Alta', 'Luísa', 2, 3, 1),
        ('SERTTEL-10', 'Atualizar bibliotecas de ícones', 'Concluído', 'DevOps', 'Baixa', 'Felipe', 1, 1, 0),
        ('SERTTEL-11', 'Definir novos padrões de sidebar', 'Concluído', 'Design', 'Alta', 'Júlia', 6, 4, 1),
        ('SERTTEL-12', 'Configurar deploy do dashboard na Vercel', 'Concluído', 'DevOps', 'Média', 'Felipe', 0, 0, 2)
      ) AS v(task_key, title, column_title, sector, priority, assignee_name, comments_count, attachments_count, position)
      JOIN kanban_columns c ON c.title = v.column_title;
  END IF;
END $$;

-- Sincroniza o estado da sequence sem reduzi-la caso o script seja reexecutado.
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
