begin;
select set_config('request.jwt.claim.sub',(select user_id::text from dashboard_private.members where can_edit limit 1),true);
set local role authenticated;
do $test$
declare
 op uuid:=gen_random_uuid(); task uuid; col uuid; tag uuid; r jsonb; payload jsonb;
 version_v bigint; path text; object_name text; message uuid:=gen_random_uuid();
begin
 select id into strict col from public.kanban_columns where not is_private and not is_archived limit 1;
 select id into strict tag from public.kanban_tags limit 1;
 payload:=jsonb_build_object('title','QA integrado','column_id',col,'sector','TIC','assignee_names',array['QA','Teste'],'priority','Média','reminder_enabled',false,'reminder_hours',24);
 r:=public.web_task_save_v1(op,null,null,payload,array[tag]);
 task:=(r->>'id')::uuid;
 if r is distinct from public.web_task_save_v1(op,null,null,payload,array[tag]) then raise exception 'duplicate creation';end if;
 if jsonb_array_length(r->'assignee_names')<>2 or jsonb_array_length(r->'kanban_task_tags')<1 then raise exception 'missing metadata';end if;
 version_v:=(r->>'mobile_version')::bigint;
 r:=public.mobile_task_apply_v2(gen_random_uuid(),task,version_v,'Alterada no app',null,col,null,'{}');
 if r->>'status' is distinct from 'applied' then raise exception 'mobile update %',r->>'status';end if;
 begin
  perform public.web_task_save_v1(gen_random_uuid(),task,version_v,'{"title":"modal antigo"}',null);
  raise exception 'conflict expected';
 exception when sqlstate 'PT409' then null;end;
 select mobile_version into version_v from public.kanban_tasks where id=task;
 r:=public.web_task_save_v1(gen_random_uuid(),task,version_v,'{"priority":"Alta"}',array[tag]);
 if r->>'title' is distinct from 'Alterada no app' then raise exception 'lost mobile change';end if;
 path:=task::text||'/'||message::text||'/'||auth.uid()::text||'/0.pdf';
 insert into storage.objects(name,bucket_id,owner_id,metadata) values(path,'kanban-comment-images',auth.uid()::text,'{"mimetype":"application/pdf","size":100}');
 perform public.mobile_publish_comment_v1(task,message,'Teste',array[path]);
 perform public.mobile_publish_comment_v1(task,message,'Teste',array[path]);
 object_name:=task::text||'/'||gen_random_uuid()::text||'.pdf';
 insert into storage.objects(name,bucket_id,owner_id,metadata) values(object_name,'kanban-task-attachments',auth.uid()::text,'{"mimetype":"application/pdf","size":100}');
 insert into public.kanban_task_attachments(task_id,storage_path,file_name,mime_type,byte_size) values(task,object_name,'QA.pdf','application/pdf',100);
 delete from storage.objects where name=object_name;
 if found then raise exception 'direct file deletion';end if;
 delete from public.kanban_tasks where id=task;
 if not found then raise exception 'delete';end if;
end $test$;
reset role;
do $test$ begin
 if (select count(*) from dashboard_private.media_cleanup)<>2 then raise exception 'missing cleanup';end if;
 update dashboard_private.media_cleanup set available_at=now()-interval '1 minute';
end $test$;
set local role service_role;
do $test$ begin
 if (select count(*) from public.claim_media_cleanup_v1())<>2 then raise exception 'worker claims';end if;
 if exists(select from public.claim_media_cleanup_v1()) then raise exception 'double claim';end if;
end $test$;
rollback;
