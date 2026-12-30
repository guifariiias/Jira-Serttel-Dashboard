begin;
insert into dashboard_private.media_cleanup(bucket,path,object_id,available_at)
select bucket_id,name,id,now()-interval '1 minute' from storage.objects o where bucket_id in ('kanban-comment-images','kanban-task-attachments') and (exists(select 1 from public.kanban_comment_images i where i.storage_path=o.name) or exists(select 1 from public.kanban_task_attachments a where a.storage_path=o.name)) limit 2;
set local role service_role;
do $test$ begin
if exists(select from public.claim_media_cleanup_v1()) then raise exception 'referenced object claimed';end if;
if public.finish_media_cleanup_v1('{}')<>0 then raise exception 'invalid ack';end if;
end $test$;reset role;
select has_function_privilege('authenticated','public.claim_media_cleanup_v1()','execute') client_access, (select count(*) from dashboard_private.media_cleanup) as queued;
rollback;
