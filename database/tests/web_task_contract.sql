begin;
select set_config('request.jwt.claim.sub',(select user_id::text from dashboard_private.members where can_edit limit 1),true);
set local role authenticated;
do $test$
declare task uuid:=gen_random_uuid(); col uuid; mutation uuid:=gen_random_uuid(); tag uuid; reply jsonb; reply2 jsonb; v bigint;
begin
 select id into strict col from public.kanban_columns where not is_archived and not is_private limit 1;
 select id into strict tag from public.kanban_tags limit 1;
 insert into public.kanban_tasks(id,task_key,column_id,title,sector,position) values(task,'QA-'||left(task::text,8),col,'QA','TIC',-1000);
 reply:=public.web_task_save_v1(mutation,task,1,'{"title":"QA atualizado","assignee_names":["QA"],"description":"Teste"}',array[tag]);
 reply2:=public.web_task_save_v1(mutation,task,1,'{"title":"QA atualizado","assignee_names":["QA"],"description":"Teste"}',array[tag]);
 if reply is distinct from reply2 or reply->>'title'<>'QA atualizado' or reply->>'assignee_name'<>'QA' then raise exception 'receipt mismatch';end if;
 v:=(reply->>'mobile_version')::bigint;
 begin perform public.web_task_save_v1(gen_random_uuid(),task,1,'{"title":"stale"}',null); raise exception 'stale write accepted';exception when sqlstate 'PT409' then null;end;
 begin perform public.web_task_save_v1(gen_random_uuid(),task,v,'{"title":"partial"}',array[gen_random_uuid()]);raise exception 'missing tag accepted';exception when sqlstate 'PT409' then null;end;
 if not exists(select from public.kanban_tasks where id=task and title='QA atualizado' and mobile_version=v) then raise exception 'atomicity';end if;
 perform public.web_task_move_v1(jsonb_build_array(jsonb_build_object('id',task,'column_id',col,'version',v,'position',-999)));
 begin perform public.web_task_move_v1(jsonb_build_array(jsonb_build_object('id',task,'column_id',col,'version',v,'position',-998)));raise exception 'stale move';exception when sqlstate 'PT409' then null;end;
select mobile_version into v from public.kanban_tasks where id=task;
 perform public.web_task_save_v1(gen_random_uuid(),task,v,'{"is_archived":true}',null);
 begin update public.kanban_tasks set title='edited' where id=task;raise exception 'archive changed';exception when insufficient_privilege then null;end;
 update public.kanban_tasks set is_archived=false,position=0 where id=task;
end $test$;
select true as atomic_update_and_conflict_passed;
rollback;
