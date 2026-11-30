-- Prazo (data) nas tarefas do Kanban. Rode no Supabase > SQL Editor. Idempotente e não destrutivo:
-- só ADICIONA uma coluna anulável; tarefas existentes ficam sem prazo. RLS: nada muda (as políticas
-- das tarefas já cobrem a coluna nova). Reversão: alter table public.kanban_tasks drop column due_date;
ALTER TABLE public.kanban_tasks ADD COLUMN IF NOT EXISTS due_date DATE;
