-- username_login.sql — OPCIONAL, rode depois do schema.sql (e, se quiser, depois do
-- auth_policies.sql). (Supabase → seu projeto → SQL Editor → New query → colar → Run)
--
-- O Supabase Auth não tem um campo nativo de "nome de usuário" — só e-mail, telefone ou
-- provedores OAuth. Este script guarda um username por usuário numa tabela `public.profiles`
-- e cria uma função que resolve username → e-mail, para que o dashboard consiga logar com
-- usuário + senha usando por baixo dos panos o `auth.signInWithPassword({ email, password })`
-- do Supabase (que continua exigindo e-mail internamente).

create table if not exists public.profiles (
    id          uuid primary key references auth.users(id) on delete cascade,
    username    text not null unique,
    created_at  timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Cada usuário só enxerga o próprio perfil (não é possível listar todos os usuários por aqui).
drop policy if exists "Usuario ve o proprio perfil" on public.profiles;
create policy "Usuario ve o proprio perfil"
    on public.profiles for select
    using (auth.uid() = id);

-- Função que resolve "username" -> "email", para o login do dashboard. Roda como
-- SECURITY DEFINER (com os privilégios de quem criou a função) só para poder consultar
-- auth.users, mas SÓ devolve o e-mail de um único usuário que bate exatamente com o username
-- informado — nunca lista ou expõe outros dados. É a única forma segura de fazer esse
-- "de-para" sem abrir a tabela auth.users para o app.
create or replace function public.get_email_for_username(p_username text)
returns text
language sql
security definer
set search_path = public
as $$
    select u.email
    from auth.users u
    join public.profiles p on p.id = u.id
    where lower(p.username) = lower(p_username)
    limit 1;
$$;

-- Por padrão, funções novas ficam acessíveis a "public"; travamos e liberamos só para quem
-- faz a chamada com a chave anônima (anon, usada na tela de login antes de logar) ou já logado.
revoke all on function public.get_email_for_username(text) from public;
grant execute on function public.get_email_for_username(text) to anon, authenticated;

-- -------------------- Como cadastrar o username de cada usuário --------------------
-- 1. Crie o usuário normalmente em Authentication → Users (e-mail + senha), como já era feito.
-- 2. Pegue o "User UID" dele na mesma tela (coluna UID, ou clique no usuário para ver o ID).
-- 3. No SQL Editor, rode (trocando os valores):
--
--    insert into public.profiles (id, username)
--    values ('cole-o-uid-aqui', 'usuario.escolhido')
--    on conflict (id) do update set username = excluded.username;
--
-- A partir daí essa pessoa consegue logar no dashboard digitando "usuario.escolhido" em vez
-- do e-mail.
