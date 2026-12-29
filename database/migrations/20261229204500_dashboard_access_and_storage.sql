create schema if not exists dashboard_private;
revoke all on schema dashboard_private from public, anon, authenticated;
grant usage on schema dashboard_private to authenticated;
create table dashboard_private.members(
 user_id uuid primary key references auth.users(id) on delete cascade,
 can_edit boolean not null default false
);
alter table dashboard_private.members enable row level security;
revoke all on dashboard_private.members from public, anon, authenticated;
grant select on dashboard_private.members to authenticated;
create policy own_membership on dashboard_private.members for select to authenticated using (user_id=(select auth.uid()));
insert into dashboard_private.members(user_id) select id from auth.users where email_confirmed_at is not null and not is_anonymous;
create function public.dashboard_access_v1() returns text language sql stable security invoker set search_path='' as $$
 select coalesce((select case when can_edit then 'editor' else 'viewer' end from dashboard_private.members where user_id=(select auth.uid())), 'none')
$$;
revoke all on function public.dashboard_access_v1() from public,anon;
grant execute on function public.dashboard_access_v1() to authenticated;
alter table public.saved_months enable row level security;
revoke all on public.saved_months from public, anon, authenticated;
grant select,insert,update,delete on public.saved_months to authenticated;
drop policy if exists "Permitir leitura publica" on public.saved_months;
drop policy if exists "Permitir insercao publica" on public.saved_months;
drop policy if exists "Permitir atualizacao publica" on public.saved_months;
drop policy if exists "Permitir exclusao publica" on public.saved_months;
create policy dashboard_read on public.saved_months for select to authenticated using ((select public.dashboard_access_v1()) in ('viewer','editor'));
create policy dashboard_add on public.saved_months for insert to authenticated with check ((select public.dashboard_access_v1())='editor');
create policy dashboard_update on public.saved_months for update to authenticated using ((select public.dashboard_access_v1())='editor') with check ((select public.dashboard_access_v1())='editor');
create policy dashboard_delete on public.saved_months for delete to authenticated using ((select public.dashboard_access_v1())='editor');
revoke all on function public.get_email_for_username(text) from public, anon, authenticated;
revoke all on function public.email_login_lookup(text) from public, anon, authenticated, service_role;
revoke execute on function public.kanban_can_see_column(uuid) from public, anon;
grant execute on function public.kanban_can_see_column(uuid) to authenticated,service_role;
drop policy if exists kanban_task_attachments_storage_delete on storage.objects;
create policy kanban_task_attachments_storage_delete on storage.objects for delete to authenticated using (
 bucket_id='kanban-task-attachments' and exists(select 1 from public.kanban_tasks t join public.kanban_columns c on c.id=t.column_id
 where t.id::text=(storage.foldername(name))[1] and not t.is_archived and not c.is_archived)
);
notify pgrst,'reload schema';
