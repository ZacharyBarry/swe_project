begin;
insert into auth.users values
 ('00000000-0000-4000-8000-000000000021','owner@example.com',now()),
 ('00000000-0000-4000-8000-000000000022','designer@example.com',now()),
 ('00000000-0000-4000-8000-000000000023','worker@example.com',now()),
 ('00000000-0000-4000-8000-000000000024','outside@example.com',now());
insert into public.workspace_admins values ('00000000-0000-4000-8000-000000000021');

do $$
declare
  owner_id uuid := '00000000-0000-4000-8000-000000000021';
  designer uuid := '00000000-0000-4000-8000-000000000022';
  worker uuid := '00000000-0000-4000-8000-000000000023';
  outsider uuid := '00000000-0000-4000-8000-000000000024';
  sheet uuid := '00000000-0000-4000-8000-000000000031';
  mark uuid := '00000000-0000-4000-8000-000000000032';
  issue uuid := '00000000-0000-4000-8000-000000000033';
  photo uuid := '00000000-0000-4000-8000-000000000034';
  pid uuid;
  placement jsonb;
  details jsonb;
begin
  perform public.bind_workspace_user(owner_id,'owner@example.com');
  pid := (public.workspace_write(owner_id,null,'create-project','{"name":"Campus repair"}')->>'id')::uuid;
  set local role service_role;
  if has_table_privilege(current_user,(select c.oid from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='auth' and c.relname='users'),'SELECT') then
    raise exception 'The backend must not have general auth.users read access';
  end if;
  if public.workspace_write(owner_id,pid,'grant','{"email":"designer@example.com","role":"architect"}')->>'pending' <> 'false' then
    raise exception 'Confirmed account must be assignable before first sign-in';
  end if;
  perform public.workspace_write(owner_id,pid,'grant','{"email":"worker@example.com","role":"contractor"}');
  if public.workspace_write(owner_id,pid,'grant','{"email":"owner@example.com","role":"contractor"}')->>'role' <> 'owner' then
    raise exception 'An existing owner must retain their role on repeated grants';
  end if;
  reset role;
  perform public.bind_workspace_user(designer,'designer@example.com');
  perform public.bind_workspace_user(worker,'worker@example.com');
  perform public.bind_workspace_user(outsider,'outside@example.com');
  begin
    perform public.reserve_workspace_upload(outsider,null,photo,'avatar',null,'photo.png','outsider/photo',1024);
    raise exception 'unapproved account could reserve storage';
  exception when insufficient_privilege then null;
  end;
  insert into public.sheets(id,project_id,filename,storage_path,page_count) values(sheet,pid,'drawing.pdf','drawing',2);
  placement := jsonb_build_object('itemId',issue,'stampId',mark,'sheetId',sheet,'typeId','00000000-0000-4000-8000-000000000101',
    'page',2,'x',0.2,'y',0.5,'title','Door stop','description','Move to hinge','roomLocation','B214','category','Doors');
  perform public.workspace_write(designer,pid,'place',placement);
  perform public.workspace_write(designer,pid,'place',placement);
  if (select count(*) from public.stamp_links where stamp_id=mark)<>1 then raise exception 'placement must be idempotent'; end if;
  perform public.workspace_write(designer,pid,'comment',jsonb_build_object('itemId',issue,'text','Original wording','commentId','00000000-0000-4000-8000-000000000041'));
  perform public.workspace_write(designer,pid,'comment',jsonb_build_object('itemId',issue,'text','Reply','commentId','00000000-0000-4000-8000-000000000042','parentId','00000000-0000-4000-8000-000000000041'));
  perform public.workspace_write(owner_id,pid,'remove-comment',jsonb_build_object('itemId',issue,'commentId','00000000-0000-4000-8000-000000000041','commentVersion',1,'reason','Test moderation'));
  if not exists(select 1 from public.comment_revisions where body='Original wording' and version=1) then raise exception 'Original wording was not preserved'; end if;
  if not exists(select 1 from public.issue_comments where body='Reply' and parent_id is not null) then raise exception 'Moderation removed the reply'; end if;
  update public.punch_items set version=1 where id=issue;
  details := jsonb_build_object('itemId',issue,'version',1,'assignee',worker);
  begin
    perform public.workspace_write(outsider,pid,'assign',details);
    raise exception 'outsider could write';
  exception when insufficient_privilege then null;
  end;
  perform public.workspace_write(designer,pid,'assign',details);
  begin
    perform public.workspace_write(designer,pid,'assign',details);
    raise exception 'stale edit was accepted';
  exception when serialization_failure then null;
  end;
  perform public.workspace_write(worker,pid,'comment',jsonb_build_object('itemId',issue,'version',2,'text','Installed'));
  perform public.reserve_workspace_upload(worker,pid,photo,'attachment',issue,'progress.png','project/progress',1024);
  perform public.workspace_write(worker,pid,'finish-attachment',jsonb_build_object('itemId',issue,'version',3,'uploadId',photo));
  perform public.workspace_write(worker,pid,'status',jsonb_build_object('itemId',issue,'version',4,'status','Ready for Review'));
  perform public.workspace_write(owner_id,pid,'approve',jsonb_build_object('itemId',issue,'version',5));
  perform public.workspace_write(owner_id,pid,'remove','{"email":"worker@example.com"}');
  if exists(select 1 from public.punch_items where id=issue and (assignee_id is not null or status<>'Completed' or approval is null)) then raise exception 'removal lost item history'; end if;
  if not exists(select 1 from public.issue_comments where item_id=issue and author_id=worker) then raise exception 'comment author lost'; end if;
  begin
    perform public.workspace_write(worker,pid,'comment',jsonb_build_object('itemId',issue,'version',7,'text','Still here'));
    raise exception 'removed member could write';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.workspace_write(owner_id,pid,'remove','{"email":"owner@example.com"}');
    raise exception 'last owner removed';
  exception when check_violation then null;
  end;
  perform public.reserve_issue_photo(designer,pid,'00000000-0000-4000-8000-000000000051',
    '00000000-0000-4000-8000-000000000052','new.png','project/new',1024);
  update public.workspace_uploads set state='ready',media_type='image/png' where id='00000000-0000-4000-8000-000000000051';
  placement := placement || '{"itemId":"00000000-0000-4000-8000-000000000052","stampId":"00000000-0000-4000-8000-000000000053",
    "roomLocation":" b214 ","initial":{"comment":"Initial evidence","commentId":"00000000-0000-4000-8000-000000000054","photos":["00000000-0000-4000-8000-000000000051"]}}';
  perform public.workspace_write(designer,pid,'place',placement);
  perform public.workspace_write(designer,pid,'place',placement);
  if (select count(*) from public.issue_files where item_id='00000000-0000-4000-8000-000000000052' and uploader_id=designer)<>1 then
    raise exception 'A retry must preserve exactly one validated attachment';
  end if;
  if (select room_location from public.punch_items where id='00000000-0000-4000-8000-000000000052')<>'B214' then
    raise exception 'Room spelling must reuse the project label';
  end if;
  perform public.workspace_write(owner_id,pid,'delete-sheet',jsonb_build_object('sheetId',sheet));
  if exists(select 1 from public.stamp_links where stamp_id=mark)
    or not exists(select 1 from public.punch_items where id=issue)
    then raise exception 'Sheet deletion did not remove only the drawing and its pins'; end if;
end$$;
set local role authenticated;
do $$ begin
  begin
    perform count(*) from public.punch_items;
    raise exception 'direct table access allowed';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
