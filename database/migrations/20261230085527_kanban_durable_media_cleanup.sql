create table dashboard_private.media_cleanup (
 bucket text not null check(bucket in ('kanban-comment-images','kanban-task-attachments')),
 path text not null,
 object_id uuid not null,
 available_at timestamptz not null default now()+interval '15 minutes',
 attempts int not null default 0,
 lease uuid,
 primary key(bucket,path)
);
alter table dashboard_private.media_cleanup enable row level security;
revoke all on dashboard_private.media_cleanup from public,anon,authenticated;
grant usage on schema dashboard_private to service_role;
grant select,insert,update,delete on dashboard_private.media_cleanup to service_role;
create table dashboard_private.media_start (started_at timestamptz not null default now());
insert into dashboard_private.media_start default values;
revoke all on dashboard_private.media_start from public,anon,authenticated;
grant select on dashboard_private.media_start to service_role;

create function dashboard_private.check_media_link() returns trigger
language plpgsql security definer set search_path='' as $$
declare b text:=case when tg_table_name='kanban_comment_images' then 'kanban-comment-images' else 'kanban-task-attachments' end;
 path_v text; task uuid;
begin
 if tg_op='DELETE' then
  path_v:=old.storage_path;
  perform pg_advisory_xact_lock(hashtextextended(b||path_v,0));
  insert into dashboard_private.media_cleanup(bucket,path,object_id)
   select b,path_v,id from storage.objects where bucket_id=b and name=path_v
   on conflict(bucket,path) do nothing;
  return old;
 end if;
 path_v:=new.storage_path;
 perform pg_advisory_xact_lock(hashtextextended(b||path_v,0));
 if tg_table_name='kanban_comment_images' then
  select task_id into task from public.kanban_comments where id=new.comment_id;
  if split_part(path_v,'/',2) is distinct from new.comment_id::text then raise check_violation;end if;
 else
  task:=new.task_id;
  perform 1 from public.kanban_tasks where id=task for update;
  if (select count(*) from public.kanban_task_attachments where task_id=task)>=10 then raise check_violation;end if;
 end if;
 if task is null or split_part(path_v,'/',1) is distinct from task::text or
 not exists(select 1 from storage.objects where bucket_id=b and name=path_v and owner_id=auth.uid()::text)
 then raise insufficient_privilege;end if;
 if exists(select from dashboard_private.media_cleanup where bucket=b and path=path_v and lease is not null) then
  raise sqlstate '40001' using message='Arquivo em limpeza. Envie o anexo novamente.';
 end if;
 delete from dashboard_private.media_cleanup where bucket=b and path=path_v;
 return new;
end $$;
revoke all on function dashboard_private.check_media_link() from public,anon,authenticated;
create trigger media_check before insert on public.kanban_comment_images for each row execute function dashboard_private.check_media_link();
create trigger media_enqueue after delete on public.kanban_comment_images for each row execute function dashboard_private.check_media_link();
create trigger media_check before insert on public.kanban_task_attachments for each row execute function dashboard_private.check_media_link();
create trigger media_enqueue after delete on public.kanban_task_attachments for each row execute function dashboard_private.check_media_link();
create policy kanban_media_delete_via_worker on storage.objects as restrictive for delete to authenticated
 using(bucket_id not in ('kanban-comment-images','kanban-task-attachments'));

create function public.claim_media_cleanup_v1() returns table(bucket_id text,storage_path text,claim uuid)
language plpgsql security invoker set search_path='' as $$
declare r dashboard_private.media_cleanup; token uuid;
begin
 insert into dashboard_private.media_cleanup(bucket,path,object_id)
 select o.bucket_id,o.name,o.id from storage.objects o
 where o.bucket_id in ('kanban-comment-images','kanban-task-attachments')
 and o.created_at>(select started_at from dashboard_private.media_start) and o.created_at<now()-interval '7 days'
 and not exists(select from public.kanban_task_attachments a where a.storage_path=o.name)
 and not exists(select from public.kanban_comment_images i where i.storage_path=o.name)
 and not exists(select from dashboard_private.media_cleanup q where q.bucket=o.bucket_id and q.path=o.name)
 limit 40 on conflict do nothing;
 for r in select * from dashboard_private.media_cleanup q where q.available_at<=now() order by q.available_at limit 20 for update skip locked loop
  if not pg_try_advisory_xact_lock(hashtextextended(r.bucket||r.path,0)) then continue;end if;
  if exists(select from public.kanban_task_attachments a where a.storage_path=r.path)
   or exists(select from public.kanban_comment_images i where i.storage_path=r.path)
   or not exists(select from storage.objects o where o.bucket_id=r.bucket and o.name=r.path and o.id=r.object_id)
  then
   delete from dashboard_private.media_cleanup q where q.bucket=r.bucket and q.path=r.path;
   continue;
  end if;
  token:=gen_random_uuid();
  update dashboard_private.media_cleanup q set attempts=attempts+1,lease=token,available_at=now()+make_interval(mins=>least(360,5*(attempts+1)))
  where q.bucket=r.bucket and q.path=r.path;
  return query select r.bucket,r.path,token;
 end loop;
end $$;
create function public.finish_media_cleanup_v1(tokens uuid[]) returns integer language sql security invoker set search_path='' as $$
 with done as (delete from dashboard_private.media_cleanup q where q.lease=any(tokens) and not exists(
  select 1 from storage.objects o where o.bucket_id=q.bucket and o.name=q.path and o.id=q.object_id) returning 1)
 select count(*)::integer from done
$$;
revoke all on function public.claim_media_cleanup_v1(),public.finish_media_cleanup_v1(uuid[]) from public,anon,authenticated;
grant execute on function public.claim_media_cleanup_v1(),public.finish_media_cleanup_v1(uuid[]) to service_role;
notify pgrst,'reload schema';