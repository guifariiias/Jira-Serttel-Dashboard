const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..','database');
const database=new PGlite();
let sql;
async function run(s){sql=s;return await database.exec(s)}
(async()=>{
try{
await run(`create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create schema storage;
create schema extensions;
create publication supabase_realtime;
create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz,is_anonymous boolean default false);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),name text,bucket_id text,owner_id text,metadata jsonb,created_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
grant usage on schema auth,storage to authenticated,anon,service_role;
grant select,insert,delete on storage.objects to authenticated,service_role;`);
await run(fs.readFileSync(path.join(root,'baseline/20261230_schema.sql'),'utf8'));
for(const name of fs.readdirSync(path.join(root,'migrations')).sort()) {
 if(name.endsWith('.sql') && name.slice(0,14) > '20261230090334') {
   await run(fs.readFileSync(path.join(root,'migrations',name),'utf8'));
 }
}
console.log('schema restored');
await run(`insert into auth.users(id,email,email_confirmed_at) values(gen_random_uuid(),'editor@example.invalid',now()),(gen_random_uuid(),'viewer@example.invalid',now());
insert into dashboard_private.members(user_id,can_edit) select id,email like 'editor%' from auth.users;
insert into public.kanban_columns(id,title,position,is_private,is_archived) values(gen_random_uuid(),'Pendente',1,false,false);
insert into public.kanban_tags(id,name,position,color) values(gen_random_uuid(),'QA',1,'#ff0000');`);
for(const f of ['web_task_contract','media_cleanup_contract','dashboard_contract','integration_contract','phase2_contract']) {
 const file=path.join(root,'tests',f+'.sql');
 await run(fs.readFileSync(file,'utf8'));
 console.log(f,'PASS');
}
}catch(e){console.error(e.message,e.where||'',e.detail||'',e.position?sql.slice(Math.max(0,e.position-100),Number(e.position)+120):'');process.exitCode=1}
finally{await database.close()}
})();
