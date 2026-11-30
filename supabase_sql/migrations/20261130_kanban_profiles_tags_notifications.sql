-- Perfil com foto, ordem global das tags e notificações individuais do quadro.

alter table public.profiles add column if not exists avatar_url text;
grant select (avatar_url) on public.profiles to authenticated;
grant update (avatar_url) on public.profiles to authenticated;

alter table public.kanban_task_tags add column if not exists position integer;
update public.kanban_task_tags t
set position = r.position
from (
  select task_id, tag_id,
         row_number() over (partition by task_id order by tag_id)::integer - 1 as position
  from public.kanban_task_tags
) r
where t.task_id = r.task_id and t.tag_id = r.tag_id and t.position is null;
alter table public.kanban_task_tags alter column position set default 0;

alter table public.kanban_tags add column if not exists position integer;
with ordered_tags as (
  select id, row_number() over (order by created_at, id)::integer - 1 as position
  from public.kanban_tags
)
update public.kanban_tags t
set position = ordered_tags.position
from ordered_tags
where t.id = ordered_tags.id and t.position is null;
alter table public.kanban_tags alter column position set default 0;
grant select (position) on public.kanban_tags to authenticated;
grant update (position) on public.kanban_tags to authenticated;

create index if not exists kanban_task_tags_task_position_idx
  on public.kanban_task_tags(task_id, position);
create index if not exists kanban_tags_position_idx
  on public.kanban_tags(position);

create table if not exists public.kanban_task_notifications (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.kanban_tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  viewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique(task_id, user_id)
);
create index if not exists kanban_task_notifications_user_unread_idx
  on public.kanban_task_notifications(user_id, viewed_at);

alter table public.kanban_task_notifications enable row level security;
drop policy if exists "kanban_notifications_own_select" on public.kanban_task_notifications;
create policy "kanban_notifications_own_select"
  on public.kanban_task_notifications for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "kanban_notifications_own_update" on public.kanban_task_notifications;
create policy "kanban_notifications_own_update"
  on public.kanban_task_notifications for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'kanban_task_notifications'
  ) then
    alter publication supabase_realtime add table public.kanban_task_notifications;
  end if;
end;
$$;

create or replace function public.kanban_sync_task_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_user_id uuid;
begin
  if tg_op = 'UPDATE' then
    delete from public.kanban_task_notifications
      where task_id = new.id
        and (new.assignee_name is null
             or not exists (
               select 1 from public.profiles p
               where p.id = user_id
                 and lower(btrim(p.username)) = lower(btrim(new.assignee_name))
             ));
  end if;

  if new.assignee_name is not null and btrim(new.assignee_name) <> '' then
    select p.id into target_user_id
    from public.profiles p
    where lower(btrim(p.username)) = lower(btrim(new.assignee_name))
    limit 1;

    if target_user_id is not null then
      insert into public.kanban_task_notifications(task_id, user_id)
      values (new.id, target_user_id)
      on conflict(task_id, user_id) do update
        set viewed_at = case
          when tg_op = 'UPDATE'
            and lower(btrim(coalesce(old.assignee_name, '')))
                is distinct from lower(btrim(coalesce(new.assignee_name, '')))
            then null
          else kanban_task_notifications.viewed_at
        end;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_kanban_sync_task_notification on public.kanban_tasks;
create trigger trg_kanban_sync_task_notification
after insert or update of assignee_name on public.kanban_tasks
for each row execute function public.kanban_sync_task_notification();

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('profile-avatars', 'profile-avatars', true, 5242880,
        array['image/jpeg','image/png','image/gif','image/webp'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "profile avatars public read" on storage.objects;
create policy "profile avatars public read"
  on storage.objects for select
  using (bucket_id = 'profile-avatars');
drop policy if exists "profile avatars own insert" on storage.objects;
create policy "profile avatars own insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "profile avatars own update" on storage.objects;
create policy "profile avatars own update"
  on storage.objects for update to authenticated
  using (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "profile avatars own delete" on storage.objects;
create policy "profile avatars own delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
