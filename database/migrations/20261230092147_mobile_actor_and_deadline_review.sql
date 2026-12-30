create or replace function public.mobile_task_apply_as_v1(
 p_actor uuid,p_mutation_id uuid,p_task_id uuid,p_expected_version bigint,
 p_title text,p_description text,p_column_id uuid,p_due_date date,p_tag_ids uuid[])
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_actor is null or auth.uid() is distinct from p_actor then raise insufficient_privilege; end if;
 if p_tag_ids is null then
  return public.mobile_task_apply_v1(p_mutation_id,p_task_id,p_expected_version,p_title,p_description,p_column_id,p_due_date);
 end if;
 return public.mobile_task_apply_v2(p_mutation_id,p_task_id,p_expected_version,p_title,p_description,p_column_id,p_due_date,p_tag_ids);
end $$;
create or replace function public.mobile_publish_comment_as_v1(p_actor uuid,p_task_id uuid,p_id uuid,p_content text,p_files text[])
returns uuid language plpgsql security invoker set search_path='' as $$
begin
 if p_actor is null or auth.uid() is distinct from p_actor then raise insufficient_privilege; end if;
 return public.mobile_publish_comment_v1(p_task_id,p_id,p_content,p_files);
end $$;
revoke all on function public.mobile_task_apply_as_v1(uuid,uuid,uuid,bigint,text,text,uuid,date,uuid[]),
 public.mobile_publish_comment_as_v1(uuid,uuid,uuid,text,text[]) from public,anon,authenticated;
grant execute on function public.mobile_task_apply_as_v1(uuid,uuid,uuid,bigint,text,text,uuid,date,uuid[]),
 public.mobile_publish_comment_as_v1(uuid,uuid,uuid,text,text[]) to authenticated;

do $$
declare sig regprocedure;
begin
 foreach sig in array array['public.claim_kanban_deadline_email()'::regprocedure,'public.kanban_collect_deadline_notifications()'::regprocedure] loop
  execute replace(pg_get_functiondef(sig),'America/Fortaleza','America/Recife');
 end loop;
 execute 'create or replace view public.kanban_deadline_email_tasks with (security_invoker=true) as ' ||
   replace(pg_get_viewdef('public.kanban_deadline_email_tasks'::regclass),'America/Fortaleza','America/Recife');
end $$;

create or replace function public.deadline_review_count_v1()
returns bigint language plpgsql security definer stable set search_path='' as $$
begin
 if auth.uid() is null or public.dashboard_access_v1() is distinct from 'editor' then raise insufficient_privilege; end if;
 return (select count(*) from public.kanban_deadline_email_deliveries
         where status='uncertain' and updated_at<now()-interval '10 minutes');
end $$;
revoke all on function public.deadline_review_count_v1() from public,anon,authenticated;
grant execute on function public.deadline_review_count_v1() to authenticated;

create or replace function public.deadline_reconcile_v1(p_id uuid,p_expected timestamptz,p_sent boolean,p_evidence text)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if p_sent is null or nullif(trim(p_evidence),'') is null or length(p_evidence)>200 or p_evidence ~ '[[:cntrl:]]' then
   raise invalid_parameter_value;
 end if;
 update public.kanban_deadline_email_deliveries
 set status=case when p_sent then 'sent' else 'failed' end,
     provider_message_id=case when p_sent then trim(p_evidence) end,
     last_error=case when not p_sent then 'confirmed_not_sent:'||trim(p_evidence) end,
     sent_at=case when p_sent then updated_at end,updated_at=now(),request_body=null
 where id=p_id and status='uncertain' and updated_at=p_expected and updated_at<now()-interval '10 minutes';
 if not found then raise exception 'Revisão desatualizada ou envio ainda em andamento'; end if;
end $$;
revoke all on function public.deadline_reconcile_v1(uuid,timestamptz,boolean,text) from public,anon,authenticated;
grant execute on function public.deadline_reconcile_v1(uuid,timestamptz,boolean,text) to service_role;
notify pgrst,'reload schema';
