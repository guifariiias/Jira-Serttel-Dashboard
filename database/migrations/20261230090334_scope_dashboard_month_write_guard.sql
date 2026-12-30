CREATE OR REPLACE FUNCTION public.dashboard_save_v1(p_actor uuid, p_mutation uuid, p_changes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 item jsonb; rec public.saved_months; expected uuid; rev uuid; k text; response jsonb:='{}'; prior dashboard_private.receipts; fp text;
begin
 if auth.uid() is distinct from p_actor or public.dashboard_access_v1()<>'editor' then raise insufficient_privilege;end if;
 if p_mutation is null or jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) not between 1 and 120 then raise check_violation;end if;
 fp:=md5('months:'||p_changes::text);
 perform pg_advisory_xact_lock(hashtextextended(p_mutation::text,0));
 select * into prior from dashboard_private.receipts where actor=p_actor and mutation=p_mutation;
 if found then
  if prior.fingerprint<>fp then raise check_violation;end if;
  return prior.result;
 end if;
 perform set_config('dashboard.writing','v1',true);
 for item in select value from jsonb_array_elements(p_changes) order by value->>'key' loop
  k:=item->>'key'; expected:=(item->>'expected')::uuid; rev:=null;
  if k is null or response ? k then raise check_violation;end if;
  if item->'row'='null'::jsonb then
   delete from public.saved_months where month_key=k and revision=expected;
   if not found then raise sqlstate 'PT409' using message='month_conflict';end if;
  else
   rec:=jsonb_populate_record(null::public.saved_months,item->'row');
   if k is distinct from rec.mes||'_'||rec.ano or rec.ano !~ '^[0-9]{4}$' or
      rec.mes not in ('Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro') or
      jsonb_typeof(rec.issues) is distinct from 'array' or jsonb_typeof(rec.resolved_types) is distinct from 'array' or
      jsonb_typeof(rec.critical_priorities) is distinct from 'array' or jsonb_typeof(rec.active_sectors) is distinct from 'array'
      then raise check_violation;end if;
   if expected is null then
    insert into public.saved_months(month_key,mes,ano,data_inicio,data_fim,source,saved_at,issues,resolved_types,critical_priorities,active_sectors)
    values(k,rec.mes,rec.ano,rec.data_inicio,rec.data_fim,rec.source,rec.saved_at,rec.issues,rec.resolved_types,rec.critical_priorities,rec.active_sectors)
    on conflict(month_key) do nothing returning revision into rev;
   else
    update public.saved_months set data_inicio=rec.data_inicio,data_fim=rec.data_fim,source=rec.source,saved_at=rec.saved_at,
    issues=rec.issues,resolved_types=rec.resolved_types,critical_priorities=rec.critical_priorities,active_sectors=rec.active_sectors
    where month_key=k and revision=expected returning revision into rev;
   end if;
   if rev is null then raise sqlstate 'PT409' using message='month_conflict';end if;
  end if;
  response:=response||jsonb_build_object(k,rev);
 end loop;
 insert into dashboard_private.receipts(actor,mutation,fingerprint,result) values(p_actor,p_mutation,fp,response);
 perform set_config('dashboard.writing','off',true);
 return response;
end $function$;
