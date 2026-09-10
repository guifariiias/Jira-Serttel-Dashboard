-- schema.sql — rode este script inteiro no SQL Editor do seu projeto Supabase
-- (Supabase → seu projeto → SQL Editor → New query → colar → Run)
--
-- Cria a tabela que guarda a "biblioteca de meses" (os mesmos dados que hoje ficam só no
-- localStorage do navegador), com RLS habilitado e o Realtime ligado, para que qualquer
-- mês importado por um usuário apareça automaticamente para todos os outros.

create table if not exists public.saved_months (
    month_key           text primary key,          -- ex: "Agosto_2026" (buildMonthKey no dashboard)
    mes                  text not null,             -- ex: "Agosto"
    ano                  text not null,              -- ex: "2026"
    data_inicio          text,                       -- ex: "01/08/2026"
    data_fim             text,                       -- ex: "31/08/2026"
    source               text,                       -- "Dados fixos (planilhas)" ou "Importado manualmente"
    saved_at             text,                       -- data/hora legível de quando foi salvo
    issues               jsonb not null default '[]'::jsonb,  -- array de chamados (chave, resumo, setor, ...)
    resolved_types       jsonb not null default '[]'::jsonb,
    critical_priorities  jsonb not null default '[]'::jsonb,
    active_sectors       jsonb not null default '[]'::jsonb,
    updated_at           timestamptz not null default now()
);

-- Mantém updated_at sempre atualizado a cada UPDATE (útil para depuração/auditoria).
create or replace function public.set_saved_months_updated_at()
returns trigger as $$
begin
    new.updated_at = now();
    return new;
end;
$$ language plpgsql;

drop trigger if exists trg_saved_months_updated_at on public.saved_months;
create trigger trg_saved_months_updated_at
    before update on public.saved_months
    for each row execute function public.set_saved_months_updated_at();

-- Habilita Row Level Security (obrigatório) e libera leitura/escrita apenas para requisições
-- feitas por um usuário autenticado (Supabase Auth) — agora que o dashboard tem login de
-- verdade (Auth.js), a chave anônima sozinha não é mais suficiente para ler ou alterar dados.
alter table public.saved_months enable row level security;

drop policy if exists "Permitir leitura publica" on public.saved_months;
drop policy if exists "Permitir leitura para autenticados" on public.saved_months;
create policy "Permitir leitura para autenticados"
    on public.saved_months for select
    using (auth.role() = 'authenticated');

drop policy if exists "Permitir insercao publica" on public.saved_months;
drop policy if exists "Permitir insercao para autenticados" on public.saved_months;
create policy "Permitir insercao para autenticados"
    on public.saved_months for insert
    with check (auth.role() = 'authenticated');

drop policy if exists "Permitir atualizacao publica" on public.saved_months;
drop policy if exists "Permitir atualizacao para autenticados" on public.saved_months;
create policy "Permitir atualizacao para autenticados"
    on public.saved_months for update
    using (auth.role() = 'authenticated');

drop policy if exists "Permitir exclusao publica" on public.saved_months;
drop policy if exists "Permitir exclusao para autenticados" on public.saved_months;
create policy "Permitir exclusao para autenticados"
    on public.saved_months for delete
    using (auth.role() = 'authenticated');

-- Liga o Realtime (Postgres Changes) para esta tabela — é o que permite que o dashboard
-- de outros usuários receba INSERT/UPDATE/DELETE ao vivo, sem precisar recarregar a página.
alter publication supabase_realtime add table public.saved_months;
