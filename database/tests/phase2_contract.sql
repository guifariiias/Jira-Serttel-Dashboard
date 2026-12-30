begin;
select set_config('request.jwt.claim.sub',(select user_id::text from dashboard_private.members where can_edit limit 1),true);
set local role authenticated;
do $test$
declare col uuid; r jsonb; task uuid; msg uuid:=gen_random_uuid();
begin
 if public.deadline_review_count_v1()<0 then raise exception 'invalid count';end if;
 if has_function_privilege('authenticated','public.deadline_reconcile_v1(uuid,timestamptz,boolean,text)','execute') then raise exception 'review exposed';end if;
 if has_function_privilege('anon','public.mobile_publish_comment_as_v1(uuid,uuid,uuid,text,text[])','execute') then raise exception 'anon';end if;
 select id into strict col from public.kanban_columns where not is_archived and not is_private limit 1;
 task:=gen_random_uuid();
 begin
  perform public.mobile_task_apply_as_v1(gen_random_uuid(),gen_random_uuid(),task,null,'QA',null,col,null,null);
  raise exception 'actor';
 exception when insufficient_privilege then null;end;
 begin
  perform public.mobile_publish_comment_as_v1(gen_random_uuid(),task,msg,'QA','{}');
  raise exception 'comment actor';
 exception when insufficient_privilege then null;end;
 r:=public.mobile_task_apply_as_v1(auth.uid(),gen_random_uuid(),task,null,'QA',null,col,null,null);
 if r->>'status' is distinct from 'applied' then raise exception 'apply %', r->>'status';end if;
 if not exists (select 1 from public.kanban_board_metadata_v1 where id=task and file_count=0) then raise exception 'count'; end if;
 perform public.mobile_publish_comment_as_v1(auth.uid(),task,msg,'QA','{}');
 perform public.mobile_publish_comment_as_v1(auth.uid(),task,msg,'QA','{}');
 if (select count(*) from public.kanban_comments where id=msg)<>1 then raise exception 'duplicate'; end if;
end $test$;
reset role;
select set_config('request.jwt.claim.sub',(select user_id::text from dashboard_private.members where not can_edit limit 1),true);
set local role authenticated;
do $$begin
 perform public.deadline_review_count_v1();
 raise exception 'viewer';
exception when insufficient_privilege then null;end $$;
rollback;
