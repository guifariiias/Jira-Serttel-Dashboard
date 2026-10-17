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
CREATE TABLE IF NOT EXISTS kanban_tasks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  task_key TEXT NOT NULL,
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

-- 4. Relação tarefa x tags (N:N) ------------------------------------------
CREATE TABLE IF NOT EXISTS kanban_task_tags (
  task_id UUID REFERENCES kanban_tasks(id) ON DELETE CASCADE,
  tag_id UUID REFERENCES kanban_tags(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, tag_id)
);

-- Índices -------------------------------------------------------------------
-- task_key único: se duas pessoas criarem tarefas ao mesmo tempo, o front tenta a próxima chave.
CREATE UNIQUE INDEX IF NOT EXISTS kanban_tasks_task_key_uq ON kanban_tasks (task_key);
CREATE INDEX IF NOT EXISTS kanban_tasks_column_idx ON kanban_tasks (column_id, is_archived, position);
CREATE INDEX IF NOT EXISTS kanban_task_tags_tag_idx ON kanban_task_tags (tag_id);

-- Funções usadas pelo front (reordenação atômica) ---------------------------
-- SECURITY INVOKER (padrão): as políticas de RLS abaixo continuam valendo.
CREATE OR REPLACE FUNCTION kanban_move_tasks(items JSONB)
RETURNS VOID LANGUAGE sql AS $$
  UPDATE kanban_tasks t
     SET column_id = (i->>'column_id')::uuid,
         position  = (i->>'position')::int
    FROM jsonb_array_elements(items) AS i
   WHERE t.id = (i->>'id')::uuid;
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
        ('TOTSVC-1021', 'Ajustar layout da sidebar', 'Backlog', 'Suporte', 'Baixa', 'João', 1, 0, 0),
        ('TOTSVC-1022', 'Implementar nova página Kanban', 'Backlog', 'Desenvolvimento', 'Alta', 'Maria', 2, 1, 1),
        ('TOTSVC-1023', 'Mapear permissões de acesso por setor', 'Backlog', 'Suporte', 'Média', 'Ana', 0, 0, 2),
        ('TOTSVC-1029', 'Documentar fluxo de importação de meses', 'Backlog', 'Desenvolvimento', 'Baixa', 'Pedro', 3, 2, 3),
        ('TOTSVC-1024', 'Revisar design do card', 'A Fazer', 'Design', 'Média', 'Carlos', 3, 2, 0),
        ('TOTSVC-1025', 'Validar fluxo de usuários', 'A Fazer', 'UX', 'Alta', 'Ana', 4, 1, 1),
        ('TOTSVC-1030', 'Padronizar mensagens de erro do login', 'A Fazer', 'Desenvolvimento', 'Média', 'Luísa', 1, 0, 2),
        ('TOTSVC-1026', 'Desenvolver backend do Kanban', 'Em Progresso', 'Engenharia', 'Crítica', 'Pedro', 5, 1, 0),
        ('TOTSVC-1027', 'Testes de carga da nova página', 'Em Progresso', 'QA', 'Alta', 'Luísa', 2, 3, 1),
        ('TOTSVC-1019', 'Atualizar bibliotecas de ícones', 'Concluído', 'DevOps', 'Baixa', 'Felipe', 1, 1, 0),
        ('TOTSVC-1020', 'Definir novos padrões de sidebar', 'Concluído', 'Design', 'Alta', 'Júlia', 6, 4, 1),
        ('TOTSVC-1018', 'Configurar deploy do dashboard na Vercel', 'Concluído', 'DevOps', 'Média', 'Felipe', 0, 0, 2)
      ) AS v(task_key, title, column_title, sector, priority, assignee_name, comments_count, attachments_count, position)
      JOIN kanban_columns c ON c.title = v.column_title;
  END IF;
END $$;
