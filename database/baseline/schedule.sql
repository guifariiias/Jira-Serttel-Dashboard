begin;
do $check$
begin
 if not exists(select from vault.decrypted_secrets where name='kanban_deadline_job_url' and decrypted_secret ~ '^https://[^/]+/api/cron/kanban-deadline-emails$')
 or not exists(select from vault.decrypted_secrets where name='kanban_deadline_cron_secret' and length(decrypted_secret)>0)
 then raise exception 'Configure o cron e o Vault para este ambiente.';end if;
end $check$;
select cron.schedule('kanban-deadline-emails','*/5 * * * *',$job$
select net.http_post(
        url := endpoint.decrypted_secret,
        headers := jsonb_build_object(
            'Authorization', 'Bearer ' || token.decrypted_secret,
            'Content-Type', 'application/json'
        ),
        timeout_milliseconds := 65000
    )
    from vault.decrypted_secrets endpoint
    cross join vault.decrypted_secrets token
    where endpoint.name = 'kanban_deadline_job_url' and token.name = 'kanban_deadline_cron_secret';
$job$);
select cron.schedule('kanban-in-app-deadline-notifications','*/5 * * * *',$job$
select public.kanban_collect_deadline_notifications()
$job$);
select cron.schedule('kanban-storage-cleanup','*/10 * * * *',$job$
select net.http_post(
 url:=(select regexp_replace(decrypted_secret,'/kanban-deadline-emails$','/kanban-storage-cleanup') from vault.decrypted_secrets where name='kanban_deadline_job_url'),
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='kanban_deadline_cron_secret')),
 body:='{}'::jsonb,timeout_milliseconds:=30000
);
$job$);
commit;
