-- auth_policies.sql — OPCIONAL, rode depois do schema.sql e depois de criar os usuários de login.
-- (Supabase → seu projeto → SQL Editor → New query → colar → Run)
--
-- O schema.sql original libera a tabela `saved_months` para qualquer requisição com a chave
-- "anon" (using (true)), porque na época o dashboard só tinha uma senha simples no navegador,
-- sem login de verdade. Agora que o dashboard tem login via Supabase Auth (Auth.js), este
-- script troca as políticas para exigir um usuário autenticado — ou seja, só quem passou pela
-- tela de login consegue ler/gravar os meses salvos.
--
-- Rode isto SOMENTE depois de já ter criado pelo menos um usuário em
-- Authentication → Users, e de confirmar que o login está funcionando no dashboard.
-- Caso contrário, ninguém (nem o próprio dashboard) vai conseguir ler os meses até logar.

drop policy if exists "Permitir leitura publica" on public.saved_months;
drop policy if exists "Permitir insercao publica" on public.saved_months;
drop policy if exists "Permitir atualizacao publica" on public.saved_months;
drop policy if exists "Permitir exclusao publica" on public.saved_months;

create policy "Leitura apenas autenticado"
    on public.saved_months for select
    using (auth.role() = 'authenticated');

create policy "Insercao apenas autenticado"
    on public.saved_months for insert
    with check (auth.role() = 'authenticated');

create policy "Atualizacao apenas autenticado"
    on public.saved_months for update
    using (auth.role() = 'authenticated');

create policy "Exclusao apenas autenticado"
    on public.saved_months for delete
    using (auth.role() = 'authenticated');

-- Para reverter (voltar ao acesso público, sem exigir login), rode novamente o bloco de
-- políticas "using (true)" que está em schema.sql.
