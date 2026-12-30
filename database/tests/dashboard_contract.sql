begin;
do $test$ begin
 if has_table_privilege('anon','public.saved_months','SELECT,INSERT,UPDATE,DELETE') then raise exception 'anon';end if;
 if has_function_privilege('anon','public.get_email_for_username(text)','execute') then raise exception 'lookup';end if;
end $test$;
select set_config('request.jwt.claim.sub',(select user_id::text from dashboard_private.members where can_edit limit 1),true);
set local role authenticated;
do $test$ declare op uuid:=gen_random_uuid(); a jsonb; b jsonb; changes jsonb:='[{"key":"Janeiro_1888","row":{"mes":"Janeiro","ano":"1888","issues":[],"resolved_types":[],"critical_priorities":[],"active_sectors":[]}}]';
begin
 if public.dashboard_access_v1()<>'editor' then raise exception 'expected editor';end if;
 a:=public.dashboard_save_v1(auth.uid(),op,changes);
 b:=public.dashboard_save_v1(auth.uid(),op,changes);
 if a is distinct from b then raise exception 'receipt';end if;
 begin perform public.dashboard_save_v1(auth.uid(),gen_random_uuid(),changes);raise exception 'expected conflict';exception when sqlstate 'PT409' then null;end;
 begin update public.saved_months set source='web antigo' where month_key='Janeiro_1888';raise exception 'legacy write';exception when insufficient_privilege then null;end;
 perform public.dashboard_save_v1(auth.uid(),gen_random_uuid(),jsonb_build_array(jsonb_build_object('key','Janeiro_1888','expected',a->>'Janeiro_1888','row',null)));
end $test$;
reset role;
select set_config('request.jwt.claim.sub',(select user_id::text from dashboard_private.members where not can_edit limit 1),true);
set local role authenticated;
do $test$ begin
 if public.dashboard_access_v1()<>'viewer' then raise exception 'expected viewer';end if;
 begin perform public.dashboard_save_v1(auth.uid(),gen_random_uuid(),'[]');raise exception 'unexpected access';exception when insufficient_privilege then null;end;
 begin update dashboard_private.members set can_edit=true where user_id=auth.uid();raise exception 'self promotion';exception when insufficient_privilege then null;end;
end $test$;
rollback;
