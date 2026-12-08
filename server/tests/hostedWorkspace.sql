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
  perform public.workspace_write(owner_id,pid,'grant','{"email":"designer@example.com","role":"architect"}');
  perform public.workspace_write(owner_id,pid,'grant','{"email":"worker@example.com","role":"contractor"}');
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
