begin;
set local search_path = public, extensions, pg_catalog;
set local check_function_bodies = off;

create schema dashboard_private;
create schema kanban_private;
create schema mobile_sync_private;
revoke all on schema dashboard_private,kanban_private,mobile_sync_private from public,anon,authenticated;
grant usage on schema dashboard_private to authenticated,service_role;
grant usage on schema mobile_sync_private to authenticated;
create sequence public.kanban_task_key_seq;

create table dashboard_private.media_cleanup (
  "bucket" text not null,
  "path" text not null,
  "object_id" uuid not null,
  "available_at" timestamp with time zone not null,
  "attempts" integer not null,
  "lease" uuid
);
alter table dashboard_private.media_cleanup enable row level security;

create table dashboard_private.media_start (
  "started_at" timestamp with time zone not null
);
alter table dashboard_private.media_start enable row level security;

create table dashboard_private.members (
  "user_id" uuid not null,
  "can_edit" boolean not null
);
alter table dashboard_private.members enable row level security;

create table dashboard_private.receipts (
  "actor" uuid not null,
  "mutation" uuid not null,
  "fingerprint" text not null,
  "result" jsonb not null,
  "created_at" timestamp with time zone not null
);
alter table dashboard_private.receipts enable row level security;

create table mobile_sync_private.mobile_task_receipts_v1 (
  "user_id" uuid not null,
  "client_mutation_id" uuid not null,
  "task_id" uuid not null,
  "request_fingerprint" bytea not null,
  "applied_version" bigint,
  "created_at" timestamp with time zone not null,
  "tag_ids" uuid[]
);
alter table mobile_sync_private.mobile_task_receipts_v1 enable row level security;

create table public.email_login_audit (
  "id" bigint generated always as identity not null,
  "created_at" timestamp with time zone not null,
  "email" text not null,
  "ip" text,
  "outcome" text not null,
  "user_id" uuid
);
alter table public.email_login_audit enable row level security;

create table public.kanban_columns (
  "id" uuid not null,
  "title" text not null,
  "position" integer not null,
  "created_at" timestamp with time zone,
  "is_private" boolean not null,
  "owner_id" uuid,
  "is_archived" boolean not null,
  "archived_at" timestamp with time zone
);
alter table public.kanban_columns enable row level security;

create table public.kanban_comment_images (
  "id" uuid not null,
  "comment_id" uuid not null,
  "storage_path" text not null,
  "mime_type" text not null,
  "byte_size" bigint not null,
  "created_at" timestamp with time zone not null
);
alter table public.kanban_comment_images enable row level security;

create table public.kanban_comments (
  "id" uuid not null,
  "task_id" uuid not null,
  "user_id" uuid,
  "author_name" text not null,
  "content" text not null,
  "created_at" timestamp with time zone not null
);
alter table public.kanban_comments enable row level security;

create table public.kanban_deadline_email_deliveries (
  "id" uuid not null,
  "task_id" uuid not null,
  "due_date" date not null,
  "recipient" text not null,
  "status" text not null,
  "claim_token" uuid not null,
  "available_at" timestamp with time zone not null,
  "first_attempt_at" timestamp with time zone not null,
  "updated_at" timestamp with time zone not null,
  "attempts" integer not null,
  "request_body" jsonb,
  "provider_message_id" text,
  "last_error" text,
  "sent_at" timestamp with time zone
);
alter table public.kanban_deadline_email_deliveries enable row level security;

create table public.kanban_tags (
  "id" uuid not null,
  "name" text not null,
  "color" text not null,
  "created_at" timestamp with time zone,
  "position" integer
);
alter table public.kanban_tags enable row level security;

create table public.kanban_task_attachments (
  "id" uuid not null,
  "task_id" uuid not null,
  "user_id" uuid,
  "file_name" text not null,
  "storage_path" text not null,
  "mime_type" text not null,
  "byte_size" bigint not null,
  "created_at" timestamp with time zone not null
);
alter table public.kanban_task_attachments enable row level security;

create table public.kanban_task_key_backup_20261126 (
  "task_id" uuid not null,
  "old_key" text not null,
  "new_key" text not null,
  "created_at" timestamp with time zone not null
);
alter table public.kanban_task_key_backup_20261126 enable row level security;

create table public.kanban_task_notifications (
  "id" uuid not null,
  "task_id" uuid not null,
  "user_id" uuid not null,
  "viewed_at" timestamp with time zone,
  "created_at" timestamp with time zone not null,
  "kind" text not null,
  "due_date" date,
  "dismissed_at" timestamp with time zone
);
alter table public.kanban_task_notifications enable row level security;

create table public.kanban_task_tags (
  "task_id" uuid not null,
  "tag_id" uuid not null,
  "position" integer
);
alter table public.kanban_task_tags enable row level security;

create table public.kanban_tasks (
  "id" uuid not null,
  "task_key" text not null,
  "title" text not null,
  "description" text,
  "column_id" uuid,
  "sector" text not null,
  "priority" text,
  "assignee_name" text,
  "assignee_avatar" text,
  "comments_count" integer,
  "attachments_count" integer,
  "is_archived" boolean,
  "position" integer not null,
  "created_at" timestamp with time zone,
  "archived_with_column" boolean not null,
  "due_date" date,
  "reminder_enabled" boolean not null,
  "reminder_hours" smallint not null,
  "reminder_recipients" text[] not null,
  "assignee_names" text[],
  "mobile_version" bigint not null,
  "mobile_change_tx" bigint not null
);
alter table public.kanban_tasks enable row level security;

create table public.mobile_android_releases (
  "platform" text not null,
  "package_name" text not null,
  "channel" text not null,
  "build_number" integer not null,
  "version_name" text not null,
  "folder" text not null,
  "size_bytes" integer not null,
  "sha256" text not null
);
alter table public.mobile_android_releases enable row level security;

create table public.mobile_app_releases (
  "platform" text not null,
  "package_name" text not null,
  "channel" text not null,
  "build_number" integer not null,
  "version_name" text not null,
  "download_url" text not null
);
alter table public.mobile_app_releases enable row level security;

create table public.mobile_release_uploads (
  "token_hash" text not null,
  "folder" text not null,
  "parts" integer not null,
  "expires_at" timestamp with time zone not null
);
alter table public.mobile_release_uploads enable row level security;

create table public.profiles (
  "id" uuid not null,
  "username" text not null,
  "created_at" timestamp with time zone not null,
  "updated_at" timestamp with time zone not null,
  "avatar_url" text
);
alter table public.profiles enable row level security;

create table public.saved_months (
  "month_key" text not null,
  "mes" text not null,
  "ano" text not null,
  "data_inicio" text,
  "data_fim" text,
  "source" text,
  "saved_at" text,
  "issues" jsonb not null,
  "resolved_types" jsonb not null,
  "critical_priorities" jsonb not null,
  "active_sectors" jsonb not null,
  "updated_at" timestamp with time zone not null,
  "revision" uuid not null
);
alter table public.saved_months enable row level security;

CREATE OR REPLACE FUNCTION public.claim_kanban_deadline_email()
 RETURNS TABLE(id uuid, claim_token uuid, task_id uuid, task_key text, title text, due_at timestamp with time zone, recipient text, attempts integer)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
    update public.kanban_deadline_email_deliveries delivery
    set status = case when request_body is null then 'failed' else 'uncertain' end,
        last_error = coalesce(last_error, 'retry_window_expired'),
        updated_at = now(), request_body = null
    where status in ('processing', 'retry') and available_at <= now()
        and (first_attempt_at <= now() - interval '23 hours'
            or (due_date + time '23:59') at time zone 'America/Fortaleza' <= now());

    with candidate as (
        select task.id, task.due_date, task.task_key, task.title, task.due_at, address.email
        from public.kanban_deadline_email_tasks task
        cross join lateral unnest(task.reminder_recipients) as address(email)
        left join public.kanban_deadline_email_deliveries delivery
            on delivery.task_id = task.id and delivery.due_date = task.due_date and delivery.recipient = address.email
        where task.due_date between (now() at time zone 'America/Fortaleza')::date
            and (now() at time zone 'America/Fortaleza')::date + 30
            and task.due_at > now()
            and task.due_at <= now() + make_interval(hours => task.reminder_hours)
            and (delivery.id is null or (
                delivery.status in ('processing', 'retry') and delivery.available_at <= now()
                and delivery.first_attempt_at > now() - interval '23 hours'
            ))
        order by task.due_at, task.id, address.email
        limit 1
    ), claimed as (
        insert into public.kanban_deadline_email_deliveries as delivery
            (task_id, due_date, recipient, status, available_at)
        select candidate.id, candidate.due_date, candidate.email, 'processing', now() + interval '2 minutes'
        from candidate
        on conflict (task_id, due_date, recipient) do update
        set status = 'processing', claim_token = excluded.claim_token,
            available_at = excluded.available_at, updated_at = now(), attempts = delivery.attempts + 1
        where delivery.status in ('processing', 'retry') and delivery.available_at <= now()
            and delivery.first_attempt_at > now() - interval '23 hours'
        returning delivery.id, delivery.claim_token, delivery.task_id, delivery.recipient, delivery.attempts
    )
    select claimed.id, claimed.claim_token, claimed.task_id, candidate.task_key::text, candidate.title,
        candidate.due_at, claimed.recipient, claimed.attempts
    from claimed join candidate on candidate.id = claimed.task_id;
$function$;

CREATE OR REPLACE FUNCTION public.claim_media_cleanup_v1()
 RETURNS TABLE(bucket_id text, storage_path text, claim uuid)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.dashboard_access_v1()
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce((select case when can_edit then 'editor' else 'viewer' end from dashboard_private.members where user_id=(select auth.uid())), 'none')
$function$;

CREATE OR REPLACE FUNCTION dashboard_private.check_media_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION dashboard_private.require_month_rpc()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if current_user in ('authenticated','anon') and current_setting('dashboard.writing',true) is distinct from 'v1' then
  raise insufficient_privilege using message='Atualize o dashboard antes de salvar.';
 end if;
 if tg_op='DELETE' then return old;end if;
 new.revision:=gen_random_uuid();
 return new;
end $function$;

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


CREATE OR REPLACE FUNCTION public.email_login_lookup(p_email text)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT u.id
  FROM auth.users u
  WHERE lower(u.email) = lower(p_email)
    AND u.deleted_at IS NULL
    AND (u.banned_until IS NULL OR u.banned_until < now())
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.finish_media_cleanup_v1(tokens uuid[])
 RETURNS integer
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 with done as (delete from dashboard_private.media_cleanup q where q.lease=any(tokens) and not exists(
  select 1 from storage.objects o where o.bucket_id=q.bucket and o.name=q.path and o.id=q.object_id) returning 1)
 select count(*)::integer from done
$function$;

CREATE OR REPLACE FUNCTION public.get_email_for_username(p_username text)
 RETURNS text
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    select u.email
    from auth.users u
    join public.profiles p on p.id = u.id
    where lower(p.username) = lower(p_username)
    limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.kanban_archive_column(col_id uuid)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE c public.kanban_columns%ROWTYPE;
BEGIN
  SELECT * INTO c FROM public.kanban_columns WHERE id = col_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Coluna não encontrada'; END IF;
  IF c.is_archived THEN RETURN; END IF;
  IF c.owner_id IS NOT NULL AND c.owner_id <> auth.uid() THEN
    RAISE EXCEPTION 'Só quem criou a coluna pode arquivá-la';
  END IF;
  -- tarefas primeiro (a coluna ainda está visível); depois a coluna
  UPDATE public.kanban_tasks SET is_archived = TRUE, archived_with_column = TRUE
   WHERE column_id = col_id AND NOT is_archived;
  UPDATE public.kanban_columns
     SET is_archived = TRUE, archived_at = NOW(), owner_id = COALESCE(owner_id, auth.uid())
   WHERE id = col_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.kanban_can_see_column(col uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT col IS NULL OR EXISTS (
    SELECT 1 FROM public.kanban_columns c
     WHERE c.id = col AND (NOT c.is_private OR c.owner_id = auth.uid())
  );
$function$;

CREATE OR REPLACE FUNCTION public.kanban_collect_deadline_notifications()
 RETURNS integer
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  with candidates as (
    select task.id, task.due_date, coalesce(task.assignee_names, array[task.assignee_name]) as assignees
    from public.kanban_tasks task
    join public.kanban_columns col on col.id = task.column_id
    where task.due_date between (now() at time zone 'America/Fortaleza')::date
        and (now() at time zone 'America/Fortaleza')::date + 30
      and cardinality(coalesce(task.assignee_names, array_remove(array[task.assignee_name], null))) > 0
      and (task.due_date + time '23:59') at time zone 'America/Fortaleza' > now()
      and (task.due_date + time '23:59') at time zone 'America/Fortaleza' <= now() + make_interval(hours => task.reminder_hours)
      and not task.is_archived and not col.is_archived and not col.is_private
      and lower(btrim(col.title)) !~ '^(conclu|(entregues?|finalizad[oa]s?|arquivad[oa]s?)([[:space:][:punct:]]|$))'
      and not exists (
        select 1 from public.kanban_task_tags link
        join public.kanban_tags tag on tag.id = link.tag_id
        where link.task_id = task.id
          and lower(btrim(tag.name)) ~ '^(conclu|(entregues?|finalizad[oa]s?|arquivad[oa]s?)([[:space:][:punct:]]|$))'
      )
    for share of task skip locked
  ), added as (
    insert into public.kanban_task_notifications(task_id, user_id, kind, due_date)
    select candidate.id, recipient.id, 'deadline', candidate.due_date
    from candidates candidate
    cross join lateral unnest(candidate.assignees) as assignee(name)
    cross join lateral (
      select profile.id from public.profiles profile
      where lower(btrim(profile.username)) = lower(nullif(btrim(assignee.name), ''))
      order by profile.id limit 1
    ) recipient
    on conflict on constraint kanban_task_notifications_event_unique do nothing
    returning 1
  )
  select count(*)::integer from added;
$function$;

CREATE OR REPLACE FUNCTION public.kanban_columns_lock_privacy()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.is_private := OLD.is_private;
  NEW.owner_id := OLD.owner_id;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.kanban_comments_set_profile_author()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  profile_username TEXT;
BEGIN
  NEW.user_id := COALESCE(NEW.user_id, auth.uid());
  IF NEW.user_id IS NOT NULL THEN
    SELECT p.username INTO profile_username
      FROM public.profiles AS p
     WHERE p.id = NEW.user_id;
  END IF;
  IF profile_username IS NOT NULL THEN
    NEW.author_name := profile_username;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.kanban_deadline_disable_without_due_date()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
    new.reminder_enabled := false;
    return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.kanban_deadline_email_valid(email text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE STRICT
 SET search_path TO ''
AS $function$
    select char_length(email) <= 254
       and char_length(split_part(email, '@', 1)) <= 64
       and email collate "C" ~ $email$^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$$email$;
$function$;

CREATE OR REPLACE FUNCTION public.kanban_deadline_recipients_valid(recipients text[])
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE STRICT
 SET search_path TO ''
AS $function$
    select coalesce(array_ndims(recipients), 1) = 1
       and cardinality(recipients) <= 10
       and cardinality(recipients) = count(distinct email)
       and coalesce(bool_and(public.kanban_deadline_email_valid(email)), true)
    from unnest(recipients) as recipient(email);
$function$;

CREATE OR REPLACE FUNCTION public.kanban_move_tasks(items jsonb)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE
  item JSONB;
  task_uuid UUID;
  target_column UUID;
  target_position INT;
  status_tag UUID;
  status_tags UUID[];
BEGIN
  FOR item IN SELECT value FROM jsonb_array_elements(items) LOOP
    task_uuid := (item->>'id')::UUID;
    target_column := (item->>'column_id')::UUID;
    target_position := (item->>'position')::INT;

    UPDATE public.kanban_tasks
       SET column_id = target_column, position = target_position
     WHERE id = task_uuid;

    IF item ? 'status_tag_ids' THEN
      SELECT COALESCE(array_agg(value::UUID), ARRAY[]::UUID[])
        INTO status_tags
        FROM jsonb_array_elements_text(item->'status_tag_ids') AS tags(value);

      DELETE FROM public.kanban_task_tags
       WHERE task_id = task_uuid AND tag_id = ANY(status_tags);

      status_tag := NULLIF(item->>'status_tag_id', '')::UUID;
      IF status_tag IS NOT NULL THEN
        INSERT INTO public.kanban_task_tags (task_id, tag_id)
        VALUES (task_uuid, status_tag)
        ON CONFLICT (task_id, tag_id) DO NOTHING;
      END IF;
    END IF;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.kanban_next_task_key()
 RETURNS text
 LANGUAGE plpgsql
AS $function$
DECLARE
  next_number BIGINT;
BEGIN
  next_number := nextval('public.kanban_task_key_seq');
  RETURN 'SERTTEL-' || CASE
    WHEN next_number < 10 THEN '0' || next_number::TEXT
    ELSE next_number::TEXT
  END;
END;
$function$;

CREATE OR REPLACE FUNCTION kanban_private.can_change_storage_object(bucket text, object_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  folder text;
begin
  if bucket not in ('kanban-task-attachments', 'kanban-comment-images') then return true; end if;
  folder := split_part(object_name, '/', 1);
  if folder !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return true; end if;
  return not coalesce(kanban_private.task_is_archived(folder::uuid), false);
end;
$function$;

CREATE OR REPLACE FUNCTION kanban_private.protect_archived_task_children()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  previous_task uuid;
  next_task uuid;
begin
  if tg_table_name = 'kanban_comment_images' then
    if tg_op <> 'INSERT' then
      select c.task_id into previous_task from public.kanban_comments c where c.id = old.comment_id;
    end if;
    if tg_op <> 'DELETE' then
      select c.task_id into next_task from public.kanban_comments c where c.id = new.comment_id;
    end if;
  else
    if tg_op <> 'INSERT' then previous_task := old.task_id; end if;
    if tg_op <> 'DELETE' then next_task := new.task_id; end if;
  end if;

  if kanban_private.task_is_archived(previous_task)
     or (next_task is distinct from previous_task and kanban_private.task_is_archived(next_task)) then
    raise exception 'O conteúdo de uma tarefa arquivada é somente leitura.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION kanban_private.protect_archived_task()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  column_is_archived boolean := exists (
    select 1 from public.kanban_columns col where col.id = old.column_id and col.is_archived
  );
begin
  if coalesce(old.is_archived, false) or column_is_archived then
    -- A restauração só muda o estado de arquivo e a posição. A coluna precisa estar ativa.
    if tg_op = 'UPDATE'
       and old.is_archived and not new.is_archived and not new.archived_with_column
       and not column_is_archived
       and (to_jsonb(old) - array['is_archived', 'archived_with_column', 'position'])
          = (to_jsonb(new) - array['is_archived', 'archived_with_column', 'position']) then
      return new;
    end if;
    raise exception 'A tarefa arquivada é somente leitura. Restaure-a para fazer alterações.'
      using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION kanban_private.protect_column_with_archived_tasks()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if exists (
    select 1 from public.kanban_tasks task
    where task.column_id = old.id and (task.is_archived or old.is_archived)
  ) then
    raise exception 'Restaure as tarefas arquivadas desta coluna antes de excluí-la.'
      using errcode = '42501';
  end if;
  return old;
end;
$function$;

CREATE OR REPLACE FUNCTION kanban_private.sync_task_assignees()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'UPDATE' then
    if new.assignee_names is not distinct from old.assignee_names then
      if new.assignee_name is not distinct from old.assignee_name then
        return new;
      end if;
      -- Clientes antigos podem mudar o nome principal. Preserve os demais nomes.
      if old.assignee_names is not null then
        new.assignee_names = array[new.assignee_name]
          || coalesce(old.assignee_names[2:cardinality(old.assignee_names)], '{}'::text[]);
      end if;
    end if;
  end if;

  if new.assignee_names is not null then
    with cleaned as (
      select btrim(regexp_replace(value, '[[:space:]]+', ' ', 'g')) as name, ordinal
      from unnest(new.assignee_names) with ordinality as input(value, ordinal)
    ), deduplicated as (
      select distinct on (lower(name)) name, ordinal
      from cleaned
      where nullif(name, '') is not null
      order by lower(name), ordinal
    )
    select coalesce(array_agg(name order by ordinal), '{}'::text[])
    into new.assignee_names
    from deduplicated;
    new.assignee_name = new.assignee_names[1];
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION kanban_private.task_is_archived(task_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(task.is_archived, false) or coalesce(col.is_archived, false)
  from public.kanban_tasks task
  left join public.kanban_columns col on col.id = task.column_id
  where task.id = task_id
  for no key update of task;
$function$;

CREATE OR REPLACE FUNCTION public.kanban_reorder_columns(ids uuid[])
 RETURNS void
 LANGUAGE sql
AS $function$
  UPDATE kanban_columns c
     SET position = o.ord - 1
    FROM unnest(ids) WITH ORDINALITY AS o(id, ord)
   WHERE c.id = o.id;
$function$;

CREATE OR REPLACE FUNCTION public.kanban_restore_column(col_id uuid)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE c public.kanban_columns%ROWTYPE;
BEGIN
  SELECT * INTO c FROM public.kanban_columns WHERE id = col_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Coluna não encontrada'; END IF;
  IF c.owner_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Só quem criou a coluna pode restaurá-la';
  END IF;
  UPDATE public.kanban_columns
     SET is_archived = FALSE, archived_at = NULL,
         position = (SELECT COALESCE(MAX(position), -1) + 1 FROM public.kanban_columns WHERE NOT is_archived)
   WHERE id = col_id;
  UPDATE public.kanban_tasks SET is_archived = FALSE, archived_with_column = FALSE
   WHERE column_id = col_id AND archived_with_column;
END;
$function$;

CREATE OR REPLACE FUNCTION public.kanban_sync_comment_count()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF pg_trigger_depth() = 1 THEN
      UPDATE public.kanban_tasks
         SET comments_count = GREATEST(0, COALESCE(comments_count, 0) - 1)
       WHERE id = OLD.task_id;
    END IF;
    RETURN OLD;
  END IF;

  UPDATE public.kanban_tasks
     SET comments_count = COALESCE(comments_count, 0) + 1
   WHERE id = NEW.task_id;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.kanban_sync_task_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  recipient_ids uuid[] := '{}'::uuid[];
begin
  if tg_op = 'UPDATE' then
    if new.assignee_name is not distinct from old.assignee_name
       and new.assignee_names is not distinct from old.assignee_names
       and new.column_id is not distinct from old.column_id then
      return new;
    end if;
  end if;

  if exists (select 1 from public.kanban_columns col where col.id = new.column_id and not col.is_private) then
    select coalesce(array_agg(distinct recipient.id), '{}'::uuid[])
    into recipient_ids
    from unnest(coalesce(new.assignee_names, array[new.assignee_name])) as assignee(name)
    cross join lateral (
      select profile.id from public.profiles profile
      where lower(btrim(profile.username)) = lower(nullif(btrim(assignee.name), ''))
      order by profile.id limit 1
    ) recipient;
  end if;

  if tg_op = 'UPDATE' then
    delete from public.kanban_task_notifications
    where task_id = new.id and user_id <> all(recipient_ids);
  end if;

  insert into public.kanban_task_notifications(task_id, user_id)
  select new.id, recipient from unnest(recipient_ids) as recipients(recipient)
  on conflict on constraint kanban_task_notifications_event_unique do nothing;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.mobile_publish_comment_v1(p_task_id uuid, p_id uuid, p_content text, p_files text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  body text := btrim(p_content);
  prefix text := p_task_id::text || '/' || p_id::text || '/' || actor::text || '/';
  saved public.kanban_comments%rowtype;
  attached integer;
begin
  if actor is null then raise insufficient_privilege; end if;
  if p_task_id is null or p_id is null or body is null or length(body) not between 1 and 2000
      or p_files is null or cardinality(p_files) > 5 then raise check_violation; end if;
  perform 1 from public.kanban_tasks t where t.id = p_task_id and not coalesce(t.is_archived,false)
    and (t.column_id is null or exists (
      select 1 from public.kanban_columns c where c.id=t.column_id and not c.is_archived))
    for update;
  if not found then raise insufficient_privilege; end if;
  select * into saved from public.kanban_comments where id = p_id;
  if found then
    if saved.user_id is distinct from actor or saved.task_id <> p_task_id or saved.content <> body
      or array(select storage_path from public.kanban_comment_images where comment_id=p_id order by storage_path)
        is distinct from p_files then raise check_violation; end if;
    return p_id;
  end if;
  insert into public.kanban_comments(id,task_id,user_id,author_name,content)
    values(p_id,p_task_id,actor,'Usuário',body);
  insert into public.kanban_comment_images(comment_id,storage_path,mime_type,byte_size)
    select p_id, o.name, o.metadata->>'mimetype', (o.metadata->>'size')::bigint
    from unnest(p_files) with ordinality f(path,ord)
    join storage.objects o on o.bucket_id='kanban-comment-images' and o.name=f.path
    where o.owner_id=actor::text and (o.metadata->>'size')::bigint between 1 and
      case when o.metadata->>'mimetype'='application/pdf' then 10485760 else 5242880 end
    and o.name = prefix || (f.ord-1)::text || '.' ||
      case o.metadata->>'mimetype' when 'image/jpeg' then 'jpg' when 'image/png' then 'png'
        when 'image/gif' then 'gif' when 'image/webp' then 'webp' when 'application/pdf' then 'pdf' end
    order by f.ord;
  get diagnostics attached = row_count;
  if attached <> cardinality(p_files) then raise check_violation; end if;
  return p_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.mobile_stamp_task_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'UPDATE' and new.comments_count is distinct from old.comments_count
    and (to_jsonb(new) - 'comments_count') = (to_jsonb(old) - 'comments_count') then
    return new;
  end if;
  new.mobile_version := case when tg_op = 'INSERT' then 1 else old.mobile_version + 1 end;
  new.mobile_change_tx := pg_catalog.pg_current_xact_id()::text::bigint;
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION mobile_sync_private.column_status_tags()
 RETURNS TABLE(column_id uuid, tag_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select c.id, picked.id
  from public.kanban_columns c
  cross join lateral (select mobile_sync_private.status_name(c.title) as value) column_name
  cross join lateral (
    select t.id
    from public.kanban_tags t
    cross join lateral (select mobile_sync_private.status_name(t.name) as value) tag_name
    where tag_name.value = column_name.value
      or (tag_name.value, column_name.value) in (
        ('em progresso', 'em andamento'), ('em andamento', 'em progresso'),
        ('concluida', 'concluido'), ('concluido', 'concluida')
      )
    order by (tag_name.value = column_name.value) desc, t.position, t.created_at, t.id
    limit 1
  ) picked
  where not c.is_private and not c.is_archived
$function$;

CREATE OR REPLACE FUNCTION mobile_sync_private.stamp_task_tag_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_old uuid := case when tg_op <> 'INSERT' then old.task_id end;
  v_new uuid := case when tg_op <> 'DELETE' then new.task_id end;
begin
  if tg_op = 'UPDATE' and (old.task_id, old.tag_id) is not distinct from (new.task_id, new.tag_id) then
    return null;
  end if;
  update public.kanban_tasks t
    set mobile_change_tx = t.mobile_change_tx
    where t.id in (v_old, v_new)
      and not (t.mobile_version = 1 and t.mobile_change_tx = pg_current_xact_id()::text::bigint);
  return null;
end
$function$;

CREATE OR REPLACE FUNCTION mobile_sync_private.status_name(text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select btrim(regexp_replace(
    lower(regexp_replace(normalize(coalesce($1, ''), NFD), U&'[\0300-\036f]', '', 'g')),
    '[^a-z0-9]+', ' ', 'g'
  ))
$function$;

CREATE OR REPLACE FUNCTION public.mobile_tag_catalog_v1()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with status as materialized (
    select tag_id, array_agg(column_id order by column_id) as columns
    from mobile_sync_private.column_status_tags() group by tag_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'name', t.name, 'color', t.color,
    'status_columns', coalesce(status.columns, '{}'::uuid[])
  ) order by t.position, t.created_at, t.id), '[]'::jsonb)
  from public.kanban_tags t left join status on status.tag_id = t.id
$function$;

CREATE OR REPLACE FUNCTION public.mobile_task_apply_v1(p_mutation_id uuid, p_task_id uuid, p_expected_version bigint, p_title text, p_description text, p_column_id uuid, p_due_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_subject uuid := auth.uid();
  v_title text := pg_catalog.btrim(p_title);
  v_description text := nullif(pg_catalog.btrim(p_description), '');
  v_fingerprint bytea;
  v_previous mobile_sync_private.mobile_task_receipts_v1%rowtype;
  v_task public.kanban_tasks%rowtype;
  v_column public.kanban_columns%rowtype;
  v_tag uuid;
  v_status text := 'applied';
begin
  if v_subject is null then
    raise insufficient_privilege;
  end if;

  if p_mutation_id is null or p_task_id is null or v_title is null
    or length(v_title) not between 1 and 120 or length(v_description) > 2000
    or p_expected_version < 1 then
    return pg_catalog.jsonb_build_object('status', 'invalid');
  end if;

  v_fingerprint := pg_catalog.sha256(pg_catalog.convert_to(
    pg_catalog.jsonb_build_array(p_task_id, p_expected_version, v_title,
      v_description, p_column_id, p_due_date)::text, 'UTF8'
  ));

  insert into mobile_sync_private.mobile_task_receipts_v1(client_mutation_id, task_id, request_fingerprint)
  values (p_mutation_id, p_task_id, v_fingerprint)
  on conflict (user_id, client_mutation_id) do nothing;

  if not found then
    select * into v_previous from mobile_sync_private.mobile_task_receipts_v1
    where user_id = v_subject and client_mutation_id = p_mutation_id;

    if v_previous.request_fingerprint is distinct from v_fingerprint or v_previous.applied_version is null then
      return pg_catalog.jsonb_build_object('status', 'invalid');
    end if;

    select * into v_task from public.kanban_tasks where id = p_task_id;
    return pg_catalog.jsonb_build_object('status', 'duplicate', 'applied_version', v_previous.applied_version,
      'task', case when v_task.id is not null then public.mobile_task_json_v1(v_task) end);
  end if;

  begin
    if p_expected_version is null then
      select * into v_column from public.kanban_columns
      where id = p_column_id and not is_archived
      for share;

      if not found then
        v_status := 'unavailable';
      else
        insert into public.kanban_tasks (id, title, description, column_id, sector, priority, due_date, is_archived, position)
        values (p_task_id, v_title, v_description, v_column.id, case when v_column.is_private then '' else 'TIC' end,
          'Média', p_due_date, false, (
            select coalesce(min(t.position) - 1, 0) from public.kanban_tasks t
            where t.column_id = v_column.id and not coalesce(t.is_archived, false)
          ))
        on conflict (id) do nothing
        returning * into v_task;

        if not found then
          v_status := 'conflict';
          select * into v_task from public.kanban_tasks where id = p_task_id;
        elsif not v_column.is_private then
          select tag.id into v_tag from public.kanban_tags tag
          where lower(btrim(tag.name)) = lower(btrim(v_column.title))
            or (lower(btrim(v_column.title)), lower(btrim(tag.name))) in (
              ('em andamento', 'em progresso'), ('em progresso', 'em andamento'),
              ('concluído', 'concluída'), ('concluída', 'concluído')
            )
          order by (lower(btrim(tag.name)) = lower(btrim(v_column.title))) desc, tag.position, tag.id
          limit 1;
          if v_tag is not null then
            insert into public.kanban_task_tags(task_id, tag_id, position) values (v_task.id, v_tag, 0);
          end if;
        end if;
      end if;
    else
      update public.kanban_tasks t set title = v_title, description = v_description, due_date = p_due_date
      where t.id = p_task_id and t.mobile_version = p_expected_version and not coalesce(t.is_archived, false)
        and (t.column_id is null or exists (
          select 1 from public.kanban_columns c where c.id = t.column_id and not c.is_archived
        ))
      returning t.* into v_task;

      if not found then
        select * into v_task from public.kanban_tasks where id = p_task_id;
        v_status := case when v_task.id is null then 'unavailable' else 'conflict' end;
      end if;
    end if;
  exception
    when insufficient_privilege or check_violation or foreign_key_violation then
      v_task := null;
      v_status := 'unavailable';
  end;

  if v_status <> 'applied' then
    delete from mobile_sync_private.mobile_task_receipts_v1
      where user_id = v_subject and client_mutation_id = p_mutation_id;
    return pg_catalog.jsonb_build_object('status', v_status,
      'task', case when v_task.id is not null then public.mobile_task_json_v1(v_task) end);
  end if;

  update mobile_sync_private.mobile_task_receipts_v1 set applied_version = v_task.mobile_version
  where user_id = v_subject and client_mutation_id = p_mutation_id;

  return pg_catalog.jsonb_build_object('status', 'applied', 'applied_version', v_task.mobile_version,
    'task', public.mobile_task_json_v1(v_task));
end
$function$;

CREATE OR REPLACE FUNCTION public.mobile_task_apply_v2(p_mutation_id uuid, p_task_id uuid, p_expected_version bigint, p_title text, p_description text, p_column_id uuid, p_due_date date, p_tag_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := auth.uid();
  v_requested uuid[];
  v_saved uuid[];
  v_selected uuid[];
  v_reply jsonb;
  v_task public.kanban_tasks%rowtype;
  v_private boolean;
begin
  if v_actor is null then raise insufficient_privilege; end if;
  if p_tag_ids is null or array_position(p_tag_ids, null) is not null then
    return jsonb_build_object('status', 'invalid');
  end if;
  select coalesce(array_agg(distinct id order by id), '{}'::uuid[])
    into v_requested from unnest(p_tag_ids) as requested(id);

  v_reply := public.mobile_task_apply_v1(p_mutation_id, p_task_id, p_expected_version,
    p_title, p_description, p_column_id, p_due_date);
  if v_reply->>'status' = 'duplicate' then
    select tag_ids into v_saved from mobile_sync_private.mobile_task_receipts_v1
      where user_id = v_actor and client_mutation_id = p_mutation_id;
    if v_saved is distinct from v_requested then
      return jsonb_build_object('status', 'invalid');
    end if;
    return v_reply;
  elsif v_reply->>'status' <> 'applied' then
    return v_reply;
  end if;

  if (select count(*) from public.kanban_tags t where t.id = any(v_requested)) <> cardinality(v_requested) then
    raise check_violation;
  end if;

  select * into v_task from public.kanban_tasks where id = p_task_id;
  select c.is_private into v_private from public.kanban_columns c where c.id = v_task.column_id;

  if coalesce(v_private, false) then
    v_selected := v_requested;
  else
    with status as materialized (select * from mobile_sync_private.column_status_tags())
    select coalesce(array_agg(id order by id), '{}'::uuid[]) into v_selected
    from (
      select requested.id from unnest(v_requested) as requested(id)
      where not exists (select 1 from status where status.tag_id = requested.id)
      union
      select tag_id from status where column_id = v_task.column_id
    ) selected;
  end if;

  delete from public.kanban_task_tags
  where task_id = p_task_id and not (tag_id = any(v_selected));
  insert into public.kanban_task_tags(task_id, tag_id, position)
  select p_task_id, tag.id, (row_number() over (order by tag.position, tag.id) - 1)::integer
  from public.kanban_tags tag
  where tag.id = any(v_selected)
  on conflict (task_id, tag_id) do nothing;

  select * into v_task from public.kanban_tasks where id = p_task_id;
  update mobile_sync_private.mobile_task_receipts_v1
    set tag_ids = v_requested, applied_version = v_task.mobile_version
    where user_id = v_actor and client_mutation_id = p_mutation_id;
  return jsonb_build_object('status', 'applied', 'applied_version', v_task.mobile_version,
    'task', public.mobile_task_json_v1(v_task));
exception
  when check_violation or foreign_key_violation then
    return jsonb_build_object('status', 'invalid');
end
$function$;

CREATE OR REPLACE FUNCTION public.mobile_task_json_v1(t kanban_tasks)
 RETURNS jsonb
 LANGUAGE sql
 STABLE STRICT
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'id', t.id, 'task_key', t.task_key, 'title', t.title, 'description', t.description,
    'column_id', t.column_id, 'due_date', t.due_date, 'archived', coalesce(t.is_archived, false),
    'version', t.mobile_version, 'change_tx', t.mobile_change_tx,
    'tag_ids', coalesce((
      select jsonb_agg(link.tag_id order by link.position, link.tag_id)
      from public.kanban_task_tags link where link.task_id = t.id
    ), '[]'::jsonb)
  )
$function$;

CREATE OR REPLACE FUNCTION public.mobile_task_page_v1(p_after_tx bigint, p_after_id uuid, p_full boolean)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
  if p_full then
    return query
      select public.mobile_task_json_v1(t) from public.kanban_tasks t
      where t.id > p_after_id order by t.id limit 100;
  else
    return query
      select public.mobile_task_json_v1(t) from public.kanban_tasks t
      where (t.mobile_change_tx, t.id) > (p_after_tx, p_after_id)
        and t.mobile_change_tx < pg_catalog.pg_snapshot_xmin(pg_catalog.pg_current_snapshot())::text::bigint
      order by t.mobile_change_tx, t.id limit 100;
  end if;
end
$function$;

CREATE OR REPLACE FUNCTION public.prepare_kanban_deadline_email(delivery_id uuid, token uuid, body jsonb)
 RETURNS TABLE(request_body jsonb)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
    update public.kanban_deadline_email_deliveries delivery
    set request_body = coalesce(delivery.request_body, body), updated_at = now()
    from public.kanban_deadline_email_tasks task
    where delivery.id = delivery_id and delivery.claim_token = token and delivery.status = 'processing'
        and delivery.available_at > now() and delivery.first_attempt_at > now() - interval '23 hours'
        and task.id = delivery.task_id and task.due_date = delivery.due_date
        and delivery.recipient = any(task.reminder_recipients)
        and task.due_at > now() and task.due_at <= now() + make_interval(hours => task.reminder_hours)
    returning delivery.request_body;
$function$;

CREATE OR REPLACE FUNCTION public.prepare_kanban_deadline_gmail(delivery_id uuid, token uuid, body jsonb)
 RETURNS TABLE(request_body jsonb)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
    prepared jsonb;
begin
    select p.request_body into prepared
    from public.prepare_kanban_deadline_email(delivery_id, token, body) p;
    if not found then
        return;
    end if;

    if prepared->>'from' is distinct from body->>'from' then
        update public.kanban_deadline_email_deliveries
        set status = 'uncertain', last_error = 'email_sender_changed', request_body = null
        where id = delivery_id and claim_token = token and status = 'processing';
        return;
    end if;

    return query
    update public.kanban_deadline_email_deliveries delivery
    set status = 'uncertain', last_error = 'gmail_dispatch_unconfirmed', request_body = null
    where delivery.id = delivery_id and delivery.claim_token = token and delivery.status = 'processing'
    returning prepared;
end;
$function$;

CREATE OR REPLACE FUNCTION public.profiles_create_for_auth_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, username)
  VALUES (NEW.id, 'user_' || REPLACE(NEW.id::TEXT, '-', ''))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.profiles_protect_generated_username()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  NEW.username := REGEXP_REPLACE(BTRIM(NEW.username), '[[:space:]]+', ' ', 'g');
  IF LOWER(NEW.username) ~ '^user_[a-f0-9]{32}$'
     AND LOWER(NEW.username) <> 'user_' || REPLACE(NEW.id::TEXT, '-', '') THEN
    RAISE EXCEPTION 'Este username inicial e reservado.'
      USING ERRCODE = '23514', CONSTRAINT = 'profiles_generated_username_reserved';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.profiles_set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.purge_email_login_audit(p_days integer DEFAULT 90)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  removed bigint;
BEGIN
  IF p_days < 30 THEN
    RAISE EXCEPTION 'p_days deve ser >= 30 (os limites de tentativas usam as últimas horas de registros)';
  END IF;
  DELETE FROM public.email_login_audit WHERE created_at < now() - make_interval(days => p_days);
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_saved_months_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
    new.updated_at = now();
    return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.web_task_move_v1(items jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.web_task_save_v1(p_mutation uuid, p_id uuid, p_version bigint, p_fields jsonb, p_tags uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
end $function$;

alter table dashboard_private.media_cleanup alter column "available_at" set default (now() + '00:15:00'::interval);
alter table dashboard_private.media_cleanup alter column "attempts" set default 0;
alter table dashboard_private.media_start alter column "started_at" set default now();
alter table dashboard_private.members alter column "can_edit" set default false;
alter table dashboard_private.receipts alter column "actor" set default auth.uid();
alter table dashboard_private.receipts alter column "created_at" set default now();
alter table mobile_sync_private.mobile_task_receipts_v1 alter column "user_id" set default auth.uid();
alter table mobile_sync_private.mobile_task_receipts_v1 alter column "created_at" set default now();
alter table public.email_login_audit alter column "created_at" set default now();
alter table public.kanban_columns alter column "id" set default gen_random_uuid();
alter table public.kanban_columns alter column "position" set default 0;
alter table public.kanban_columns alter column "created_at" set default now();
alter table public.kanban_columns alter column "is_private" set default false;
alter table public.kanban_columns alter column "owner_id" set default auth.uid();
alter table public.kanban_columns alter column "is_archived" set default false;
alter table public.kanban_comment_images alter column "id" set default gen_random_uuid();
alter table public.kanban_comment_images alter column "created_at" set default now();
alter table public.kanban_comments alter column "id" set default gen_random_uuid();
alter table public.kanban_comments alter column "user_id" set default auth.uid();
alter table public.kanban_comments alter column "created_at" set default now();
alter table public.kanban_deadline_email_deliveries alter column "id" set default gen_random_uuid();
alter table public.kanban_deadline_email_deliveries alter column "claim_token" set default gen_random_uuid();
alter table public.kanban_deadline_email_deliveries alter column "first_attempt_at" set default now();
alter table public.kanban_deadline_email_deliveries alter column "updated_at" set default now();
alter table public.kanban_deadline_email_deliveries alter column "attempts" set default 1;
alter table public.kanban_tags alter column "id" set default gen_random_uuid();
alter table public.kanban_tags alter column "color" set default '#6B7280'::text;
alter table public.kanban_tags alter column "created_at" set default now();
alter table public.kanban_tags alter column "position" set default 0;
alter table public.kanban_task_attachments alter column "id" set default gen_random_uuid();
alter table public.kanban_task_attachments alter column "user_id" set default auth.uid();
alter table public.kanban_task_attachments alter column "created_at" set default now();
alter table public.kanban_task_key_backup_20261126 alter column "created_at" set default now();
alter table public.kanban_task_notifications alter column "id" set default gen_random_uuid();
alter table public.kanban_task_notifications alter column "created_at" set default now();
alter table public.kanban_task_notifications alter column "kind" set default 'assignment'::text;
alter table public.kanban_task_tags alter column "position" set default 0;
alter table public.kanban_tasks alter column "id" set default gen_random_uuid();
alter table public.kanban_tasks alter column "task_key" set default kanban_next_task_key();
alter table public.kanban_tasks alter column "priority" set default 'Média'::text;
alter table public.kanban_tasks alter column "comments_count" set default 0;
alter table public.kanban_tasks alter column "attachments_count" set default 0;
alter table public.kanban_tasks alter column "is_archived" set default false;
alter table public.kanban_tasks alter column "position" set default 0;
alter table public.kanban_tasks alter column "created_at" set default now();
alter table public.kanban_tasks alter column "archived_with_column" set default false;
alter table public.kanban_tasks alter column "reminder_enabled" set default false;
alter table public.kanban_tasks alter column "reminder_hours" set default 24;
alter table public.kanban_tasks alter column "reminder_recipients" set default '{}'::text[];
alter table public.kanban_tasks alter column "mobile_version" set default 1;
alter table public.kanban_tasks alter column "mobile_change_tx" set default 0;
alter table public.mobile_android_releases alter column "platform" set default 'android'::text;
alter table public.mobile_release_uploads alter column "expires_at" set default (now() + '00:10:00'::interval);
alter table public.profiles alter column "created_at" set default now();
alter table public.profiles alter column "updated_at" set default now();
alter table public.saved_months alter column "issues" set default '[]'::jsonb;
alter table public.saved_months alter column "resolved_types" set default '[]'::jsonb;
alter table public.saved_months alter column "critical_priorities" set default '[]'::jsonb;
alter table public.saved_months alter column "active_sectors" set default '[]'::jsonb;
alter table public.saved_months alter column "updated_at" set default now();
alter table public.saved_months alter column "revision" set default gen_random_uuid();

alter table email_login_audit add constraint email_login_audit_pkey PRIMARY KEY (id);
alter table kanban_columns add constraint kanban_columns_pkey PRIMARY KEY (id);
alter table kanban_comment_images add constraint kanban_comment_images_pkey PRIMARY KEY (id);
alter table kanban_comments add constraint kanban_comments_pkey PRIMARY KEY (id);
alter table kanban_deadline_email_deliveries add constraint kanban_deadline_email_deliveries_pkey PRIMARY KEY (id);
alter table kanban_tags add constraint kanban_tags_pkey PRIMARY KEY (id);
alter table kanban_task_attachments add constraint kanban_task_attachments_pkey PRIMARY KEY (id);
alter table kanban_task_key_backup_20261126 add constraint kanban_task_key_backup_20261126_pkey PRIMARY KEY (task_id);
alter table kanban_task_notifications add constraint kanban_task_notifications_pkey PRIMARY KEY (id);
alter table kanban_task_tags add constraint kanban_task_tags_pkey PRIMARY KEY (task_id, tag_id);
alter table kanban_tasks add constraint kanban_tasks_pkey PRIMARY KEY (id);
alter table dashboard_private.media_cleanup add constraint media_cleanup_pkey PRIMARY KEY (bucket, path);
alter table dashboard_private.members add constraint members_pkey PRIMARY KEY (user_id);
alter table mobile_android_releases add constraint mobile_android_releases_pkey PRIMARY KEY (platform, package_name, channel, build_number);
alter table mobile_app_releases add constraint mobile_app_releases_pkey PRIMARY KEY (platform, package_name, channel, build_number);
alter table mobile_release_uploads add constraint mobile_release_uploads_pkey PRIMARY KEY (token_hash);
alter table mobile_sync_private.mobile_task_receipts_v1 add constraint mobile_task_receipts_v1_pkey PRIMARY KEY (user_id, client_mutation_id);
alter table profiles add constraint profiles_pkey PRIMARY KEY (id);
alter table dashboard_private.receipts add constraint receipts_pkey PRIMARY KEY (actor, mutation);
alter table saved_months add constraint saved_months_pkey PRIMARY KEY (month_key);
alter table kanban_comment_images add constraint kanban_comment_images_storage_path_key UNIQUE (storage_path);
alter table kanban_deadline_email_deliveries add constraint kanban_deadline_email_deliveries_task_id_due_date_recipient_key UNIQUE (task_id, due_date, recipient);
alter table kanban_task_attachments add constraint kanban_task_attachments_storage_path_key UNIQUE (storage_path);
alter table kanban_task_notifications add constraint kanban_task_notifications_event_unique UNIQUE NULLS NOT DISTINCT (task_id, user_id, kind, due_date);
alter table mobile_android_releases add constraint mobile_android_releases_folder_key UNIQUE (folder);
alter table email_login_audit add constraint email_login_audit_outcome_check CHECK ((outcome = ANY (ARRAY['success'::text, 'unknown_user'::text, 'domain_blocked'::text, 'rate_limited'::text, 'error'::text])));
alter table kanban_comment_images add constraint kanban_comment_images_byte_size_check CHECK (((byte_size >= 1) AND (byte_size <= 10485760)));
alter table kanban_comment_images add constraint kanban_comment_images_mime_type_check CHECK ((mime_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/gif'::text, 'image/webp'::text, 'application/pdf'::text])));
alter table kanban_comments add constraint kanban_comments_author_name_check CHECK (((char_length(author_name) >= 1) AND (char_length(author_name) <= 120)));
alter table kanban_comments add constraint kanban_comments_content_check CHECK (((char_length(TRIM(BOTH FROM content)) >= 1) AND (char_length(TRIM(BOTH FROM content)) <= 2000)));
alter table kanban_deadline_email_deliveries add constraint kanban_deadline_email_deliveries_attempts_check CHECK ((attempts > 0));
alter table kanban_deadline_email_deliveries add constraint kanban_deadline_email_deliveries_status_check CHECK ((status = ANY (ARRAY['processing'::text, 'retry'::text, 'sent'::text, 'failed'::text, 'uncertain'::text])));
alter table kanban_tasks add constraint kanban_deadline_enabled_valid CHECK (((NOT reminder_enabled) OR ((due_date IS NOT NULL) AND (cardinality(reminder_recipients) > 0))));
alter table kanban_tasks add constraint kanban_deadline_recipients_valid CHECK (kanban_deadline_recipients_valid(reminder_recipients));
alter table kanban_task_attachments add constraint kanban_task_attachments_byte_size_check CHECK (((byte_size >= 1) AND (byte_size <= 10485760)));
alter table kanban_task_attachments add constraint kanban_task_attachments_file_name_check CHECK (((char_length(file_name) >= 1) AND (char_length(file_name) <= 255)));
alter table kanban_task_attachments add constraint kanban_task_attachments_mime_type_check CHECK ((mime_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/gif'::text, 'image/webp'::text, 'application/pdf'::text])));
alter table kanban_task_notifications add constraint kanban_task_notifications_event_check CHECK ((((kind = 'assignment'::text) AND (due_date IS NULL)) OR ((kind = 'deadline'::text) AND (due_date IS NOT NULL))));
alter table kanban_tasks add constraint kanban_tasks_priority_check CHECK ((priority = ANY (ARRAY['Baixa'::text, 'Média'::text, 'Alta'::text, 'Crítica'::text])));
alter table kanban_tasks add constraint kanban_tasks_reminder_hours_check CHECK (((reminder_hours >= 1) AND (reminder_hours <= 720)));
alter table dashboard_private.media_cleanup add constraint media_cleanup_bucket_check CHECK ((bucket = ANY (ARRAY['kanban-comment-images'::text, 'kanban-task-attachments'::text])));
alter table mobile_android_releases add constraint mobile_android_releases_build_number_check CHECK ((build_number > 0));
alter table mobile_android_releases add constraint mobile_android_releases_channel_check CHECK ((channel = ANY (ARRAY['dev'::text, 'staging'::text, 'prod'::text])));
alter table mobile_android_releases add constraint mobile_android_releases_folder_check CHECK ((folder ~ '^[a-f0-9]{64}$'::text));
alter table mobile_android_releases add constraint mobile_android_releases_platform_check CHECK ((platform = 'android'::text));
alter table mobile_android_releases add constraint mobile_android_releases_sha256_check CHECK ((sha256 ~ '^[a-f0-9]{64}$'::text));
alter table mobile_android_releases add constraint mobile_android_releases_size_bytes_check CHECK (((size_bytes >= 1) AND (size_bytes <= 268435456)));
alter table mobile_android_releases add constraint mobile_android_releases_version_name_check CHECK (((length(version_name) >= 1) AND (length(version_name) <= 30)));
alter table mobile_app_releases add constraint mobile_app_releases_build_number_check CHECK ((build_number > 0));
alter table mobile_app_releases add constraint mobile_app_releases_channel_check CHECK ((channel = ANY (ARRAY['dev'::text, 'staging'::text, 'prod'::text])));
alter table mobile_app_releases add constraint mobile_app_releases_download_url_check CHECK ((download_url ~~ 'https://%'::text));
alter table mobile_app_releases add constraint mobile_app_releases_platform_check CHECK ((platform = ANY (ARRAY['android'::text, 'ios'::text])));
alter table mobile_app_releases add constraint mobile_app_releases_version_name_check CHECK (((length(version_name) >= 1) AND (length(version_name) <= 30)));
alter table mobile_release_uploads add constraint mobile_release_uploads_folder_check CHECK ((folder ~ '^[a-f0-9]{64}$'::text));
alter table mobile_release_uploads add constraint mobile_release_uploads_parts_check CHECK (((parts >= 1) AND (parts <= 32)));
alter table mobile_release_uploads add constraint mobile_release_uploads_token_hash_check CHECK ((token_hash ~ '^[a-f0-9]{64}$'::text));
alter table profiles add constraint profiles_username_format_check CHECK (((char_length(username) >= 3) AND (char_length(username) <= 60) AND (username ~ '^[[:alnum:]][[:alnum:] ._]*[[:alnum:]]$'::text)));
alter table kanban_columns add constraint kanban_columns_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table kanban_comment_images add constraint kanban_comment_images_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES kanban_comments(id) ON DELETE CASCADE;
alter table kanban_comments add constraint kanban_comments_task_id_fkey FOREIGN KEY (task_id) REFERENCES kanban_tasks(id) ON DELETE CASCADE;
alter table kanban_comments add constraint kanban_comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table kanban_deadline_email_deliveries add constraint kanban_deadline_email_deliveries_task_id_fkey FOREIGN KEY (task_id) REFERENCES kanban_tasks(id) ON DELETE CASCADE;
alter table kanban_task_attachments add constraint kanban_task_attachments_task_id_fkey FOREIGN KEY (task_id) REFERENCES kanban_tasks(id) ON DELETE CASCADE;
alter table kanban_task_attachments add constraint kanban_task_attachments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table kanban_task_notifications add constraint kanban_task_notifications_task_id_fkey FOREIGN KEY (task_id) REFERENCES kanban_tasks(id) ON DELETE CASCADE;
alter table kanban_task_notifications add constraint kanban_task_notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table kanban_task_tags add constraint kanban_task_tags_tag_id_fkey FOREIGN KEY (tag_id) REFERENCES kanban_tags(id) ON DELETE CASCADE;
alter table kanban_task_tags add constraint kanban_task_tags_task_id_fkey FOREIGN KEY (task_id) REFERENCES kanban_tasks(id) ON DELETE CASCADE;
alter table kanban_tasks add constraint kanban_tasks_column_id_fkey FOREIGN KEY (column_id) REFERENCES kanban_columns(id) ON DELETE CASCADE;
alter table dashboard_private.members add constraint members_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table mobile_sync_private.mobile_task_receipts_v1 add constraint mobile_task_receipts_v1_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table profiles add constraint profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table dashboard_private.receipts add constraint receipts_actor_fkey FOREIGN KEY (actor) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX email_login_audit_created_idx ON public.email_login_audit USING btree (created_at);
CREATE INDEX email_login_audit_ip_idx ON public.email_login_audit USING btree (ip, created_at);
CREATE INDEX email_login_audit_email_idx ON public.email_login_audit USING btree (email, created_at);
CREATE INDEX kanban_columns_owner_idx ON public.kanban_columns USING btree (owner_id) WHERE is_private;
CREATE INDEX kanban_comment_images_comment_idx ON public.kanban_comment_images USING btree (comment_id);
CREATE INDEX kanban_comments_task_created_idx ON public.kanban_comments USING btree (task_id, created_at);
CREATE INDEX kanban_deadline_email_pending_idx ON public.kanban_deadline_email_deliveries USING btree (available_at) WHERE (status = ANY (ARRAY['processing'::text, 'retry'::text]));
CREATE INDEX kanban_tags_position_idx ON public.kanban_tags USING btree ("position");
CREATE INDEX kanban_task_attachments_task_idx ON public.kanban_task_attachments USING btree (task_id, created_at);
CREATE INDEX kanban_task_notifications_user_unread_idx ON public.kanban_task_notifications USING btree (user_id, viewed_at);
CREATE INDEX kanban_task_tags_task_position_idx ON public.kanban_task_tags USING btree (task_id, "position");
CREATE INDEX kanban_task_tags_tag_idx ON public.kanban_task_tags USING btree (tag_id);
CREATE UNIQUE INDEX kanban_tasks_task_key_uq ON public.kanban_tasks USING btree (task_key);
CREATE INDEX kanban_tasks_column_idx ON public.kanban_tasks USING btree (column_id, is_archived, "position");
CREATE INDEX kanban_tasks_mobile_cursor_idx ON public.kanban_tasks USING btree (mobile_change_tx, id);
CREATE INDEX kanban_tasks_deadline_email_idx ON public.kanban_tasks USING btree (due_date, id) WHERE (reminder_enabled AND (NOT is_archived));
CREATE UNIQUE INDEX profiles_username_lower_key ON public.profiles USING btree (lower(username));

create view kanban_deadline_email_tasks with (security_invoker=true) as  SELECT task.id,
    task.task_key,
    task.title,
    task.due_date,
    task.reminder_hours,
    task.reminder_recipients,
    ((task.due_date + '23:59:00'::time without time zone) AT TIME ZONE 'America/Fortaleza'::text) AS due_at
   FROM (kanban_tasks task
     JOIN kanban_columns col ON ((col.id = task.column_id)))
  WHERE (task.reminder_enabled AND (NOT task.is_archived) AND (NOT col.is_archived) AND (NOT col.is_private) AND (lower(btrim(col.title)) !~ '^(conclu|(entregues?|finalizad[oa]s?|arquivad[oa]s?)([[:space:][:punct:]]|$))'::text) AND (NOT (EXISTS ( SELECT 1
           FROM (kanban_task_tags link
             JOIN kanban_tags tag ON ((tag.id = link.tag_id)))
          WHERE ((link.task_id = task.id) AND (lower(btrim(tag.name)) ~ '^(conclu|(entregues?|finalizad[oa]s?|arquivad[oa]s?)([[:space:][:punct:]]|$))'::text))))));

CREATE TRIGGER kanban_columns_lock_privacy BEFORE UPDATE ON public.kanban_columns FOR EACH ROW EXECUTE FUNCTION kanban_columns_lock_privacy();
CREATE TRIGGER kanban_comments_set_profile_author BEFORE INSERT ON public.kanban_comments FOR EACH ROW EXECUTE FUNCTION kanban_comments_set_profile_author();
CREATE TRIGGER kanban_comments_sync_count AFTER INSERT OR DELETE ON public.kanban_comments FOR EACH ROW EXECUTE FUNCTION kanban_sync_comment_count();
CREATE TRIGGER kanban_deadline_disable_without_due_date BEFORE UPDATE OF due_date ON public.kanban_tasks FOR EACH ROW WHEN (((old.due_date IS NOT NULL) AND (new.due_date IS NULL))) EXECUTE FUNCTION kanban_deadline_disable_without_due_date();
CREATE TRIGGER kanban_mobile_stamp_tag_change AFTER INSERT OR DELETE OR UPDATE OF task_id, tag_id ON public.kanban_task_tags FOR EACH ROW EXECUTE FUNCTION mobile_sync_private.stamp_task_tag_change();
CREATE TRIGGER kanban_protect_archived_task BEFORE DELETE OR UPDATE ON public.kanban_tasks FOR EACH ROW EXECUTE FUNCTION kanban_private.protect_archived_task();
CREATE TRIGGER kanban_protect_archived_task_attachments BEFORE INSERT OR DELETE OR UPDATE ON public.kanban_task_attachments FOR EACH ROW EXECUTE FUNCTION kanban_private.protect_archived_task_children();
CREATE TRIGGER kanban_protect_archived_task_comment_files BEFORE INSERT OR DELETE OR UPDATE ON public.kanban_comment_images FOR EACH ROW EXECUTE FUNCTION kanban_private.protect_archived_task_children();
CREATE TRIGGER kanban_protect_archived_task_comments BEFORE INSERT OR DELETE OR UPDATE ON public.kanban_comments FOR EACH ROW EXECUTE FUNCTION kanban_private.protect_archived_task_children();
CREATE TRIGGER kanban_protect_archived_task_tags BEFORE INSERT OR DELETE OR UPDATE ON public.kanban_task_tags FOR EACH ROW EXECUTE FUNCTION kanban_private.protect_archived_task_children();
CREATE TRIGGER kanban_protect_column_with_archived_tasks BEFORE DELETE ON public.kanban_columns FOR EACH ROW EXECUTE FUNCTION kanban_private.protect_column_with_archived_tasks();
CREATE TRIGGER kanban_sync_task_assignees BEFORE INSERT OR UPDATE OF assignee_name, assignee_names ON public.kanban_tasks FOR EACH ROW EXECUTE FUNCTION kanban_private.sync_task_assignees();
CREATE TRIGGER media_check BEFORE INSERT ON public.kanban_comment_images FOR EACH ROW EXECUTE FUNCTION dashboard_private.check_media_link();
CREATE TRIGGER media_check BEFORE INSERT ON public.kanban_task_attachments FOR EACH ROW EXECUTE FUNCTION dashboard_private.check_media_link();
CREATE TRIGGER media_enqueue AFTER DELETE ON public.kanban_task_attachments FOR EACH ROW EXECUTE FUNCTION dashboard_private.check_media_link();
CREATE TRIGGER media_enqueue AFTER DELETE ON public.kanban_comment_images FOR EACH ROW EXECUTE FUNCTION dashboard_private.check_media_link();
CREATE TRIGGER profiles_create_for_auth_user AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION profiles_create_for_auth_user();
CREATE TRIGGER profiles_protect_generated_username BEFORE INSERT OR UPDATE OF username ON public.profiles FOR EACH ROW EXECUTE FUNCTION profiles_protect_generated_username();
CREATE TRIGGER profiles_set_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION profiles_set_updated_at();
CREATE TRIGGER require_month_rpc BEFORE INSERT OR DELETE OR UPDATE ON public.saved_months FOR EACH ROW EXECUTE FUNCTION dashboard_private.require_month_rpc();
CREATE TRIGGER trg_kanban_sync_task_notification AFTER INSERT OR UPDATE OF assignee_name, assignee_names, column_id ON public.kanban_tasks FOR EACH ROW EXECUTE FUNCTION kanban_sync_task_notification();
CREATE TRIGGER trg_saved_months_updated_at BEFORE UPDATE ON public.saved_months FOR EACH ROW EXECUTE FUNCTION set_saved_months_updated_at();
CREATE TRIGGER zz_kanban_mobile_stamp_v1 BEFORE INSERT OR UPDATE ON public.kanban_tasks FOR EACH ROW EXECUTE FUNCTION mobile_stamp_task_v1();

revoke all on dashboard_private.media_cleanup, dashboard_private.media_start, dashboard_private.members, dashboard_private.receipts, mobile_sync_private.mobile_task_receipts_v1, public.email_login_audit, public.kanban_columns, public.kanban_comment_images, public.kanban_comments, public.kanban_deadline_email_deliveries, public.kanban_tags, public.kanban_task_attachments, public.kanban_task_key_backup_20261126, public.kanban_task_notifications, public.kanban_task_tags, public.kanban_tasks, public.mobile_android_releases, public.mobile_app_releases, public.mobile_release_uploads, public.profiles, public.saved_months, public.kanban_deadline_email_tasks from public, anon, authenticated, service_role;

revoke all on sequence public.email_login_audit_id_seq,public.kanban_task_key_seq from public,anon,authenticated,service_role;
grant usage on sequence public.kanban_task_key_seq to authenticated,service_role;
grant usage on sequence public.email_login_audit_id_seq to service_role;

grant DELETE, INSERT, SELECT, UPDATE on dashboard_private.media_cleanup to service_role;
grant DELETE, INSERT, SELECT, UPDATE on mobile_sync_private.mobile_task_receipts_v1 to authenticated;
grant DELETE, INSERT, SELECT, UPDATE on public.email_login_audit to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_columns to anon;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_columns to authenticated;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_columns to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_comment_images to anon;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_comment_images to authenticated;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_comment_images to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_comments to anon;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_comments to authenticated;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_comments to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_deadline_email_deliveries to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_deadline_email_tasks to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_tags to anon;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_tags to authenticated;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_tags to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_task_attachments to anon;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_task_attachments to authenticated;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_task_attachments to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_task_key_backup_20261126 to anon;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_task_key_backup_20261126 to authenticated;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_task_key_backup_20261126 to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_task_notifications to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_task_tags to anon;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_task_tags to authenticated;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_task_tags to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_tasks to anon;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_tasks to authenticated;
grant DELETE, INSERT, SELECT, UPDATE on public.kanban_tasks to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.mobile_android_releases to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.mobile_app_releases to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.mobile_release_uploads to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.profiles to service_role;
grant DELETE, INSERT, SELECT, UPDATE on public.saved_months to authenticated;
grant DELETE, INSERT, SELECT, UPDATE on public.saved_months to service_role;
grant INSERT, SELECT on dashboard_private.receipts to authenticated;
grant SELECT on dashboard_private.media_start to service_role;
grant SELECT on dashboard_private.members to authenticated;
grant SELECT on public.kanban_task_notifications to anon;
grant SELECT on public.kanban_task_notifications to authenticated;
grant SELECT on public.mobile_android_releases to anon;
grant SELECT on public.mobile_android_releases to authenticated;
grant SELECT on public.mobile_app_releases to anon;
grant SELECT on public.mobile_app_releases to authenticated;
grant SELECT on public.profiles to authenticated;

revoke all on function claim_kanban_deadline_email() from public, anon, authenticated, service_role;
grant execute on function claim_kanban_deadline_email() to service_role;
revoke all on function claim_media_cleanup_v1() from public, anon, authenticated, service_role;
grant execute on function claim_media_cleanup_v1() to service_role;
revoke all on function dashboard_access_v1() from public, anon, authenticated, service_role;
grant execute on function dashboard_access_v1() to authenticated, service_role;
revoke all on function dashboard_private.check_media_link() from public, anon, authenticated, service_role;
revoke all on function dashboard_private.require_month_rpc() from public, anon, authenticated, service_role;
grant execute on function dashboard_private.require_month_rpc() to anon, authenticated, service_role;
revoke all on function dashboard_save_v1(uuid,uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function dashboard_save_v1(uuid,uuid,jsonb) to authenticated, service_role;
revoke all on function email_login_lookup(text) from public, anon, authenticated, service_role;
revoke all on function finish_media_cleanup_v1(uuid[]) from public, anon, authenticated, service_role;
grant execute on function finish_media_cleanup_v1(uuid[]) to service_role;
revoke all on function get_email_for_username(text) from public, anon, authenticated, service_role;
grant execute on function get_email_for_username(text) to service_role;
revoke all on function kanban_archive_column(uuid) from public, anon, authenticated, service_role;
grant execute on function kanban_archive_column(uuid) to anon, authenticated, service_role;
revoke all on function kanban_can_see_column(uuid) from public, anon, authenticated, service_role;
grant execute on function kanban_can_see_column(uuid) to authenticated, service_role;
revoke all on function kanban_collect_deadline_notifications() from public, anon, authenticated, service_role;
grant execute on function kanban_collect_deadline_notifications() to service_role;
revoke all on function kanban_columns_lock_privacy() from public, anon, authenticated, service_role;
grant execute on function kanban_columns_lock_privacy() to anon, authenticated, service_role;
revoke all on function kanban_comments_set_profile_author() from public, anon, authenticated, service_role;
grant execute on function kanban_comments_set_profile_author() to service_role;
revoke all on function kanban_deadline_disable_without_due_date() from public, anon, authenticated, service_role;
grant execute on function kanban_deadline_disable_without_due_date() to service_role;
revoke all on function kanban_deadline_email_valid(text) from public, anon, authenticated, service_role;
grant execute on function kanban_deadline_email_valid(text) to authenticated, service_role;
revoke all on function kanban_deadline_recipients_valid(text[]) from public, anon, authenticated, service_role;
grant execute on function kanban_deadline_recipients_valid(text[]) to authenticated, service_role;
revoke all on function kanban_move_tasks(jsonb) from public, anon, authenticated, service_role;
grant execute on function kanban_move_tasks(jsonb) to anon, authenticated, service_role;
revoke all on function kanban_next_task_key() from public, anon, authenticated, service_role;
grant execute on function kanban_next_task_key() to anon, authenticated, service_role;
revoke all on function kanban_private.can_change_storage_object(text,text) from public, anon, authenticated, service_role;
grant execute on function kanban_private.can_change_storage_object(text,text) to authenticated;
revoke all on function kanban_private.protect_archived_task_children() from public, anon, authenticated, service_role;
revoke all on function kanban_private.protect_archived_task() from public, anon, authenticated, service_role;
revoke all on function kanban_private.protect_column_with_archived_tasks() from public, anon, authenticated, service_role;
revoke all on function kanban_private.sync_task_assignees() from public, anon, authenticated, service_role;
revoke all on function kanban_private.task_is_archived(uuid) from public, anon, authenticated, service_role;
revoke all on function kanban_reorder_columns(uuid[]) from public, anon, authenticated, service_role;
grant execute on function kanban_reorder_columns(uuid[]) to anon, authenticated, service_role;
revoke all on function kanban_restore_column(uuid) from public, anon, authenticated, service_role;
grant execute on function kanban_restore_column(uuid) to anon, authenticated, service_role;
revoke all on function kanban_sync_comment_count() from public, anon, authenticated, service_role;
grant execute on function kanban_sync_comment_count() to anon, authenticated, service_role;
revoke all on function kanban_sync_task_notification() from public, anon, authenticated, service_role;
grant execute on function kanban_sync_task_notification() to service_role;
revoke all on function mobile_publish_comment_v1(uuid,uuid,text,text[]) from public, anon, authenticated, service_role;
grant execute on function mobile_publish_comment_v1(uuid,uuid,text,text[]) to authenticated, service_role;
revoke all on function mobile_stamp_task_v1() from public, anon, authenticated, service_role;
grant execute on function mobile_stamp_task_v1() to service_role;
revoke all on function mobile_sync_private.column_status_tags() from public, anon, authenticated, service_role;
grant execute on function mobile_sync_private.column_status_tags() to authenticated;
revoke all on function mobile_sync_private.stamp_task_tag_change() from public, anon, authenticated, service_role;
revoke all on function mobile_sync_private.status_name(text) from public, anon, authenticated, service_role;
grant execute on function mobile_sync_private.status_name(text) to authenticated;
revoke all on function mobile_tag_catalog_v1() from public, anon, authenticated, service_role;
grant execute on function mobile_tag_catalog_v1() to authenticated, service_role;
revoke all on function mobile_task_apply_v1(uuid,uuid,bigint,text,text,uuid,date) from public, anon, authenticated, service_role;
grant execute on function mobile_task_apply_v1(uuid,uuid,bigint,text,text,uuid,date) to authenticated, service_role;
revoke all on function mobile_task_apply_v2(uuid,uuid,bigint,text,text,uuid,date,uuid[]) from public, anon, authenticated, service_role;
grant execute on function mobile_task_apply_v2(uuid,uuid,bigint,text,text,uuid,date,uuid[]) to authenticated, service_role;
revoke all on function mobile_task_json_v1(kanban_tasks) from public, anon, authenticated, service_role;
grant execute on function mobile_task_json_v1(kanban_tasks) to authenticated, service_role;
revoke all on function mobile_task_page_v1(bigint,uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function mobile_task_page_v1(bigint,uuid,boolean) to authenticated, service_role;
revoke all on function prepare_kanban_deadline_email(uuid,uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function prepare_kanban_deadline_email(uuid,uuid,jsonb) to service_role;
revoke all on function prepare_kanban_deadline_gmail(uuid,uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function prepare_kanban_deadline_gmail(uuid,uuid,jsonb) to service_role;
revoke all on function profiles_create_for_auth_user() from public, anon, authenticated, service_role;
grant execute on function profiles_create_for_auth_user() to service_role;
revoke all on function profiles_protect_generated_username() from public, anon, authenticated, service_role;
grant execute on function profiles_protect_generated_username() to service_role;
revoke all on function profiles_set_updated_at() from public, anon, authenticated, service_role;
grant execute on function profiles_set_updated_at() to anon, authenticated, service_role;
revoke all on function purge_email_login_audit(integer) from public, anon, authenticated, service_role;
grant execute on function purge_email_login_audit(integer) to service_role;
revoke all on function set_saved_months_updated_at() from public, anon, authenticated, service_role;
grant execute on function set_saved_months_updated_at() to anon, authenticated, service_role;
revoke all on function web_task_move_v1(jsonb) from public, anon, authenticated, service_role;
grant execute on function web_task_move_v1(jsonb) to authenticated, service_role;
revoke all on function web_task_save_v1(uuid,uuid,bigint,jsonb,uuid[]) from public, anon, authenticated, service_role;
grant execute on function web_task_save_v1(uuid,uuid,bigint,jsonb,uuid[]) to authenticated, service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('kanban-comment-images','kanban-comment-images','f',10485760,'{image/jpeg,image/png,image/gif,image/webp,application/pdf}');
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('kanban-task-attachments','kanban-task-attachments','f',10485760,'{image/jpeg,image/png,image/gif,image/webp,application/pdf}');
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('mobile-updates','mobile-updates','f',8388608,'{application/octet-stream}');
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('profile-avatars','profile-avatars','t',5242880,'{image/jpeg,image/png,image/gif,image/webp}');

create policy "profile avatars own delete" on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'profile-avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
create policy "profile avatars own insert" on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'profile-avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
create policy "profile avatars own update" on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'profile-avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text))) with check (((bucket_id = 'profile-avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
create policy "profile avatars public read" on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'profile-avatars'::text));
create policy android_version_read on public.mobile_android_releases as PERMISSIVE for SELECT to anon, authenticated using (true);
create policy dashboard_add on public.saved_months as PERMISSIVE for INSERT to authenticated with check ((( SELECT dashboard_access_v1() AS dashboard_access_v1) = 'editor'::text));
create policy dashboard_delete on public.saved_months as PERMISSIVE for DELETE to authenticated using ((( SELECT dashboard_access_v1() AS dashboard_access_v1) = 'editor'::text));
create policy dashboard_read on public.saved_months as PERMISSIVE for SELECT to authenticated using ((( SELECT dashboard_access_v1() AS dashboard_access_v1) = ANY (ARRAY['viewer'::text, 'editor'::text])));
create policy dashboard_update on public.saved_months as PERMISSIVE for UPDATE to authenticated using ((( SELECT dashboard_access_v1() AS dashboard_access_v1) = 'editor'::text)) with check ((( SELECT dashboard_access_v1() AS dashboard_access_v1) = 'editor'::text));
create policy kanban_archived_storage_no_delete on storage.objects as RESTRICTIVE for DELETE to authenticated using (kanban_private.can_change_storage_object(bucket_id, name));
create policy kanban_archived_storage_no_insert on storage.objects as RESTRICTIVE for INSERT to authenticated with check (kanban_private.can_change_storage_object(bucket_id, name));
create policy kanban_archived_storage_no_update on storage.objects as RESTRICTIVE for UPDATE to authenticated using (kanban_private.can_change_storage_object(bucket_id, name)) with check (kanban_private.can_change_storage_object(bucket_id, name));
create policy kanban_columns_delete on public.kanban_columns as PERMISSIVE for DELETE to authenticated using (((NOT is_private) OR (owner_id = auth.uid())));
create policy kanban_columns_insert on public.kanban_columns as PERMISSIVE for INSERT to authenticated with check ((owner_id = auth.uid()));
create policy kanban_columns_select on public.kanban_columns as PERMISSIVE for SELECT to authenticated using (((NOT is_private) OR (owner_id = auth.uid())));
create policy kanban_columns_update on public.kanban_columns as PERMISSIVE for UPDATE to authenticated using (((NOT is_private) OR (owner_id = auth.uid()))) with check (((NOT is_private) OR (owner_id = auth.uid())));
create policy kanban_comment_images_authenticated_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'kanban-comment-images'::text) AND (EXISTS ( SELECT 1
   FROM kanban_comments c
  WHERE (((c.id)::text = (storage.foldername(objects.name))[2]) AND ((c.task_id)::text = (storage.foldername(objects.name))[1]) AND (c.user_id = auth.uid()))))));
create policy kanban_comment_images_authenticated_insert on public.kanban_comment_images as PERMISSIVE for INSERT to authenticated with check ((EXISTS ( SELECT 1
   FROM kanban_comments c
  WHERE ((c.id = kanban_comment_images.comment_id) AND (c.user_id = auth.uid())))));
create policy kanban_comment_images_authenticated_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'kanban-comment-images'::text) AND (EXISTS ( SELECT 1
   FROM kanban_comments c
  WHERE (((c.id)::text = (storage.foldername(objects.name))[2]) AND ((c.task_id)::text = (storage.foldername(objects.name))[1]) AND (c.user_id = auth.uid()))))));
create policy kanban_comment_images_authenticated_select on public.kanban_comment_images as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM kanban_comments c
  WHERE (c.id = kanban_comment_images.comment_id))));
create policy kanban_comment_images_authenticated_select on storage.objects as PERMISSIVE for SELECT to authenticated using (((bucket_id = 'kanban-comment-images'::text) AND (EXISTS ( SELECT 1
   FROM kanban_tasks t
  WHERE ((t.id)::text = (storage.foldername(objects.name))[1])))));
create policy kanban_comments_authenticated_delete_own on public.kanban_comments as PERMISSIVE for DELETE to authenticated using ((user_id = auth.uid()));
create policy kanban_comments_authenticated_insert on public.kanban_comments as PERMISSIVE for INSERT to authenticated with check (((user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM kanban_tasks t
  WHERE (t.id = kanban_comments.task_id)))));
create policy kanban_comments_authenticated_select on public.kanban_comments as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM kanban_tasks t
  WHERE (t.id = kanban_comments.task_id))));
create policy kanban_media_delete_via_worker on storage.objects as RESTRICTIVE for DELETE to authenticated using ((bucket_id <> ALL (ARRAY['kanban-comment-images'::text, 'kanban-task-attachments'::text])));
create policy kanban_notifications_own_select on public.kanban_task_notifications as PERMISSIVE for SELECT to authenticated using (((( SELECT auth.uid() AS uid) = user_id) AND (EXISTS ( SELECT 1
   FROM kanban_tasks task
  WHERE (task.id = kanban_task_notifications.task_id)))));
create policy kanban_notifications_own_update on public.kanban_task_notifications as PERMISSIVE for UPDATE to authenticated using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy kanban_tags_authenticated_all on public.kanban_tags as PERMISSIVE for ALL to authenticated using (true) with check (true);
create policy kanban_task_attachments_authenticated_delete on public.kanban_task_attachments as PERMISSIVE for DELETE to authenticated using ((EXISTS ( SELECT 1
   FROM kanban_tasks t
  WHERE (t.id = kanban_task_attachments.task_id))));
create policy kanban_task_attachments_authenticated_insert on public.kanban_task_attachments as PERMISSIVE for INSERT to authenticated with check (((user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM kanban_tasks t
  WHERE (t.id = kanban_task_attachments.task_id)))));
create policy kanban_task_attachments_authenticated_select on public.kanban_task_attachments as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM kanban_tasks t
  WHERE (t.id = kanban_task_attachments.task_id))));
create policy kanban_task_attachments_storage_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'kanban-task-attachments'::text) AND (EXISTS ( SELECT 1
   FROM (kanban_tasks t
     JOIN kanban_columns c ON ((c.id = t.column_id)))
  WHERE (((t.id)::text = (storage.foldername(objects.name))[1]) AND (NOT t.is_archived) AND (NOT c.is_archived))))));
create policy kanban_task_attachments_storage_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'kanban-task-attachments'::text) AND (EXISTS ( SELECT 1
   FROM kanban_tasks t
  WHERE ((t.id)::text = (storage.foldername(objects.name))[1])))));
create policy kanban_task_attachments_storage_select on storage.objects as PERMISSIVE for SELECT to authenticated using (((bucket_id = 'kanban-task-attachments'::text) AND (EXISTS ( SELECT 1
   FROM kanban_tasks t
  WHERE ((t.id)::text = (storage.foldername(objects.name))[1])))));
create policy kanban_task_tags_visible_task on public.kanban_task_tags as PERMISSIVE for ALL to authenticated using ((EXISTS ( SELECT 1
   FROM kanban_tasks t
  WHERE (t.id = kanban_task_tags.task_id)))) with check ((EXISTS ( SELECT 1
   FROM kanban_tasks t
  WHERE (t.id = kanban_task_tags.task_id))));
create policy kanban_tasks_visible_column on public.kanban_tasks as PERMISSIVE for ALL to authenticated using (kanban_can_see_column(column_id)) with check (kanban_can_see_column(column_id));
create policy mobile_comment_staging_visibility on storage.objects as RESTRICTIVE for SELECT to authenticated using (((bucket_id <> 'kanban-comment-images'::text) OR (split_part(name, '/'::text, 4) = ''::text) OR (owner_id = (( SELECT auth.uid() AS uid))::text) OR (EXISTS ( SELECT 1
   FROM kanban_comment_images f
  WHERE (f.storage_path = objects.name)))));
create policy mobile_comment_upload on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'kanban-comment-images'::text) AND (owner_id = (( SELECT auth.uid() AS uid))::text) AND (split_part(name, '/'::text, 3) = (( SELECT auth.uid() AS uid))::text) AND (name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-4][.](jpg|png|gif|webp|pdf)$'::text) AND (EXISTS ( SELECT 1
   FROM kanban_tasks t
  WHERE (((t.id)::text = split_part(objects.name, '/'::text, 1)) AND (NOT COALESCE(t.is_archived, false)) AND ((t.column_id IS NULL) OR (EXISTS ( SELECT 1
           FROM kanban_columns c
          WHERE ((c.id = t.column_id) AND (NOT c.is_archived)))))))) AND (NOT (EXISTS ( SELECT 1
   FROM kanban_comments c
  WHERE ((c.id)::text = split_part(objects.name, '/'::text, 2)))))));
create policy mobile_receipt_delete_v1 on mobile_sync_private.mobile_task_receipts_v1 as PERMISSIVE for DELETE to authenticated using ((( SELECT auth.uid() AS uid) = user_id));
create policy mobile_receipt_insert_v1 on mobile_sync_private.mobile_task_receipts_v1 as PERMISSIVE for INSERT to authenticated with check ((( SELECT auth.uid() AS uid) = user_id));
create policy mobile_receipt_select_v1 on mobile_sync_private.mobile_task_receipts_v1 as PERMISSIVE for SELECT to authenticated using ((( SELECT auth.uid() AS uid) = user_id));
create policy mobile_receipt_update_v1 on mobile_sync_private.mobile_task_receipts_v1 as PERMISSIVE for UPDATE to authenticated using ((( SELECT auth.uid() AS uid) = user_id)) with check ((( SELECT auth.uid() AS uid) = user_id));
create policy mobile_release_catalog_read on public.mobile_app_releases as PERMISSIVE for SELECT to anon, authenticated using (true);
create policy mobile_signed_apks_read on storage.objects as PERMISSIVE for SELECT to authenticated using (((bucket_id = 'mobile-updates'::text) AND (( SELECT auth.uid() AS uid) IS NOT NULL) AND (COALESCE(( SELECT (auth.jwt() ->> 'is_anonymous'::text)), 'false'::text) = 'false'::text) AND (EXISTS ( SELECT 1
   FROM mobile_android_releases r
  WHERE ((r.folder = split_part(objects.name, '/'::text, 1)) AND (r.channel = 'prod'::text) AND (r.package_name = 'br.com.serttel.serttel_mobile.prod'::text))))));
create policy own_membership on dashboard_private.members as PERMISSIVE for SELECT to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy profiles_authenticated_select on public.profiles as PERMISSIVE for SELECT to authenticated using (true);
create policy profiles_update_own on public.profiles as PERMISSIVE for UPDATE to authenticated using ((id = ( SELECT auth.uid() AS uid))) with check ((id = ( SELECT auth.uid() AS uid)));
create policy receipts_add on dashboard_private.receipts as PERMISSIVE for INSERT to authenticated with check ((actor = ( SELECT auth.uid() AS uid)));
create policy receipts_read on dashboard_private.receipts as PERMISSIVE for SELECT to authenticated using ((actor = ( SELECT auth.uid() AS uid)));

alter publication supabase_realtime add table public.kanban_columns;
alter publication supabase_realtime add table public.kanban_comment_images;
alter publication supabase_realtime add table public.kanban_comments;
alter publication supabase_realtime add table public.kanban_tags;
alter publication supabase_realtime add table public.kanban_task_attachments;
alter publication supabase_realtime add table public.kanban_task_notifications;
alter publication supabase_realtime add table public.kanban_task_tags;
alter publication supabase_realtime add table public.kanban_tasks;
alter publication supabase_realtime add table public.profiles;
alter publication supabase_realtime add table public.saved_months;

insert into dashboard_private.media_start default values;
commit;
