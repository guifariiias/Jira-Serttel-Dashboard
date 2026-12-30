alter trigger kanban_mobile_stamp_v1 on public.kanban_tasks rename to zz_kanban_mobile_stamp_v1;
create function public.web_task_save_v1(p_mutation uuid,p_id uuid,p_version bigint,p_fields jsonb,p_tags uuid[])
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 actor_id uuid:=auth.uid();
 saved dashboard_private.receipts;
 current_task public.kanban_tasks;
 draft public.kanban_tasks;
 dest public.kanban_columns;
 target uuid;
 ids uuid[];
 fingerprint_v text;
 result_v jsonb;
begin
 if actor_id is null or p_mutation is null then raise insufficient_privilege;end if;
 if jsonb_typeof(p_fields) is distinct from 'object' or
  p_fields - array['title','description','column_id','sector','priority','assignee_names','due_date','reminder_enabled','reminder_hours','reminder_recipients','is_archived'] <> '{}'::jsonb
  or (p_id is null)<>(p_version is null) or array_position(p_tags,null) is not null then raise check_violation;end if;
 fingerprint_v:=md5(jsonb_build_array('task-v1',p_id,p_version,p_fields,p_tags)::text);
 perform pg_advisory_xact_lock(hashtextextended(p_mutation::text,0));
 select * into saved from dashboard_private.receipts where actor=actor_id and mutation=p_mutation;
 if found then
  if saved.fingerprint<>fingerprint_v then raise sqlstate 'PT409' using message='mutation_changed';end if;
  target:=(saved.result->>'id')::uuid;
 else
  if p_id is not null then
   select * into current_task from public.kanban_tasks where id=p_id for update;
   if not found or current_task.is_archived then raise insufficient_privilege;end if;
   if current_task.mobile_version<>p_version then raise sqlstate 'PT409' using message='task_conflict';end if;
  end if;
  draft:=jsonb_populate_record(current_task,p_fields);
  if nullif(btrim(draft.title),'') is null or length(draft.title)>120 or length(draft.description)>2000 then raise check_violation;end if;
  select * into dest from public.kanban_columns where id=draft.column_id and not is_archived for update;
  if not found then raise insufficient_privilege;end if;
  if p_id is null or draft.column_id is distinct from current_task.column_id then
   select coalesce(min(t.position)-1,0) into draft.position from public.kanban_tasks t where t.column_id=dest.id and not t.is_archived;
  end if;
  if p_id is null then
   insert into public.kanban_tasks(title,description,column_id,sector,priority,assignee_names,assignee_name,due_date,position,reminder_enabled,reminder_hours,reminder_recipients)
   values(btrim(draft.title),draft.description,dest.id,draft.sector,coalesce(draft.priority,'Média'),draft.assignee_names,draft.assignee_names[1],draft.due_date,draft.position,
   coalesce(draft.reminder_enabled,false),coalesce(draft.reminder_hours,24),coalesce(draft.reminder_recipients,'{}')) returning id into target;
  else
   update public.kanban_tasks set title=btrim(draft.title),description=draft.description,column_id=dest.id,sector=draft.sector,priority=draft.priority,
    assignee_names=draft.assignee_names,assignee_name=case when p_fields?'assignee_names' then draft.assignee_names[1] else draft.assignee_name end,
    due_date=draft.due_date,position=draft.position,reminder_enabled=draft.reminder_enabled,reminder_hours=draft.reminder_hours,
    reminder_recipients=draft.reminder_recipients,is_archived=draft.is_archived
    where id=p_id and mobile_version=p_version returning id into target;
   if not found then raise sqlstate 'PT409' using message='task_conflict';end if;
  end if;
  if p_tags is not null then
   if exists(select from unnest(p_tags) requested(id) where not exists(select from public.kanban_tags tag where tag.id=requested.id)) then
    raise sqlstate 'PT409' using message='tag_unavailable';
   end if;
   with statuses as materialized (select * from mobile_sync_private.column_status_tags()),
   requested as (select id,i from unnest(p_tags) with ordinality input(id,i)
    where dest.is_private or not exists(select 1 from statuses where tag_id=id and column_id<>dest.id)
    union all select tag_id,cardinality(p_tags)+1 from statuses where column_id=dest.id and not dest.is_private)
   select coalesce(array_agg(id order by first_position),'{}'::uuid[]) into ids from (select id,min(i) first_position from requested group by id) ordered;
   delete from public.kanban_task_tags where task_id=target and not(tag_id=any(ids));
   insert into public.kanban_task_tags(task_id,tag_id,position)
    select target,id,i-1 from unnest(ids) with ordinality input(id,i)
    on conflict(task_id,tag_id) do update set position=excluded.position where public.kanban_task_tags.position is distinct from excluded.position;
  end if;
  insert into dashboard_private.receipts(actor,mutation,fingerprint,result) values(actor_id,p_mutation,fingerprint_v,jsonb_build_object('id',target));
 end if;
 select to_jsonb(t)||jsonb_build_object('kanban_task_tags',coalesce((select jsonb_agg(jsonb_build_object('tag_id',tt.tag_id) order by tt.position) from public.kanban_task_tags tt where tt.task_id=t.id),'[]'::jsonb))
 into result_v from public.kanban_tasks t where t.id=target;
 if not found then raise insufficient_privilege;end if;
 return result_v;
end $$;
revoke all on function public.web_task_save_v1(uuid,uuid,bigint,jsonb,uuid[]) from public,anon;
grant execute on function public.web_task_save_v1(uuid,uuid,bigint,jsonb,uuid[]) to authenticated;
create function public.web_task_move_v1(items jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare item jsonb;
begin
 if auth.uid() is null then raise insufficient_privilege;end if;
 for item in select value from jsonb_array_elements(items) order by value->>'id' loop
  perform 1 from public.kanban_tasks where id=(item->>'id')::uuid and mobile_version=(item->>'version')::bigint and not is_archived for update;
  if not found then raise sqlstate 'PT409' using message='task_conflict';end if;
  perform 1 from public.kanban_columns where id=(item->>'column_id')::uuid and not is_archived for share;
  if not found then raise insufficient_privilege;end if;
 end loop;
 perform public.kanban_move_tasks(items);
end $$;
revoke all on function public.web_task_move_v1(jsonb) from public,anon;
grant execute on function public.web_task_move_v1(jsonb) to authenticated;
notify pgrst,'reload schema';