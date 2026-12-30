create or replace view public.kanban_board_metadata_v1 with (security_invoker=true) as
with attachments as (
 select task_id from public.kanban_task_attachments
 union all
 select c.task_id from public.kanban_comment_images f
 join public.kanban_comments c on c.id=f.comment_id
), totals as (
 select task_id,count(*) as quantity from attachments group by task_id
), tags as (
 select task_id,jsonb_agg(jsonb_build_object('tag_id',tag_id) order by position,tag_id) as links
 from public.kanban_task_tags group by task_id
)
select t.id,coalesce(totals.quantity,0) as file_count,coalesce(tags.links,'[]'::jsonb) as links
from public.kanban_tasks t
left join totals on totals.task_id=t.id
left join tags on tags.task_id=t.id;
revoke all on public.kanban_board_metadata_v1 from public,anon,authenticated;
grant select on public.kanban_board_metadata_v1 to authenticated;
notify pgrst,'reload schema';
