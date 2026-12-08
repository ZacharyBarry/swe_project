begin;
create table public.workspace_admins (
  user_id uuid primary key references auth.users(id)
);
create table public.profiles (
  user_id uuid primary key references auth.users(id),
  email text not null,
  name text not null check (char_length(name) between 1 and 100),
  avatar_path text
);
create table public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  email text not null check (email = lower(btrim(email))),
  user_id uuid references auth.users(id),
  role text not null check (role in ('owner', 'architect', 'contractor')),
  primary key (project_id, email),
  unique (project_id, user_id)
);
create index project_members_user_idx on public.project_members(user_id);
create table public.punch_items (
  id uuid primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 150),
  description text not null check (char_length(btrim(description)) between 1 and 10000),
  room_location text not null default '' check (char_length(room_location) <= 150),
  category text not null default '' check (char_length(category) <= 60),
  status text not null default 'Open' check (status in ('Open','In Progress','Ready for Review','Completed')),
  assignee_id uuid references auth.users(id),
  approval jsonb,
  placement_request jsonb,
  version integer not null default 1,
  created_at timestamptz not null default now()
);
create index punch_items_project_idx on public.punch_items(project_id, id);
create table public.issue_comments (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.punch_items(id) on delete cascade,
  author_id uuid not null references auth.users(id),
  author_name text not null,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);
create table public.issue_files (
  id uuid primary key,
  item_id uuid not null references public.punch_items(id) on delete cascade,
  filename text not null,
  storage_path text not null unique
);
create table public.stamp_links (
  stamp_id uuid primary key references public.stamps(id) on delete cascade,
  item_id uuid not null references public.punch_items(id) on delete cascade
);
create index stamp_links_item_idx on public.stamp_links(item_id);
create table public.workspace_uploads (
  id uuid primary key,
  project_id uuid references public.projects(id),
  user_id uuid not null references auth.users(id),
  item_id uuid references public.punch_items(id) on delete set null,
  kind text not null check (kind in ('drawing','attachment','avatar')),
  filename text not null,
  storage_path text not null unique,
  bytes integer not null check (bytes between 1 and 10485760),
  state text not null default 'pending' check (state in ('pending','ready','discarded')),
  created_at timestamptz not null default now()
);
create index workspace_uploads_project_idx on public.workspace_uploads(project_id, state);
create index workspace_uploads_user_idx on public.workspace_uploads(user_id, state);
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('workspace-media','workspace-media',false,2097152,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false, file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;

alter table public.workspace_admins enable row level security;
alter table public.profiles enable row level security;
alter table public.project_members enable row level security;
alter table public.punch_items enable row level security;
alter table public.issue_comments enable row level security;
alter table public.issue_files enable row level security;
alter table public.stamp_links enable row level security;
alter table public.workspace_uploads enable row level security;
revoke all on public.workspace_admins, public.profiles, public.project_members, public.punch_items,
  public.issue_comments, public.issue_files, public.stamp_links, public.workspace_uploads from anon, authenticated;
grant select, insert, update, delete on public.workspace_admins, public.profiles, public.project_members, public.punch_items,
  public.issue_comments, public.issue_files, public.stamp_links, public.workspace_uploads to service_role;

create function public.workspace_write(actor uuid, project uuid, action text, payload jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  actor_role text;
  actor_name text;
  issue public.punch_items;
  mark public.stamps;
  target_user uuid;
  requested_item uuid := (payload->>'itemId')::uuid;
  mark_id uuid := (payload->>'stampId')::uuid;
  email_address text := lower(btrim(payload->>'email'));
  result jsonb := '{}'::jsonb;
  upload public.workspace_uploads;
begin
  if action = 'create-project' then
    if not exists(select 1 from public.workspace_admins where user_id=actor) then
      raise exception 'Only a workspace administrator can create projects' using errcode='42501';
    end if;
    insert into public.projects(name) values(payload->>'name') returning id into project;
    insert into public.project_members(project_id,email,user_id,role)
      select project,email,actor,'owner' from public.profiles where user_id=actor;
    return jsonb_build_object('id',project,'name',payload->>'name');
  end if;
  perform 1 from public.projects where id=project for update;
  select role into actor_role from public.project_members where project_id=project and user_id=actor;
  if actor_role is null then raise exception 'Project access required' using errcode='42501'; end if;
  select name into actor_name from public.profiles where user_id=actor;

  if action in ('rename-project','delete-project','grant','remove','rename-member','finish-drawing') and actor_role <> 'owner' then
    raise exception 'Project owner access required' using errcode='42501';
  end if;
  if action in ('create','edit','assign','place','link') and actor_role = 'contractor' then
    raise exception 'Project manager access required' using errcode='42501';
  end if;
  if requested_item is not null then
    select * into issue from public.punch_items where id=requested_item and project_id=project;
  end if;
  if action in ('edit','assign','status','comment','approve','finish-attachment','remove-file') then
    if issue.id is null then raise exception 'Item unavailable' using errcode='P0002'; end if;
    if (payload->>'version')::integer is distinct from issue.version then
      raise exception 'This item changed. Reload the project and try again' using errcode='40001';
    end if;
    if actor_role = 'contractor' and (issue.assignee_id is distinct from actor or issue.status='Completed') then
      raise exception 'This item is read-only for your account' using errcode='42501';
    end if;
  end if;

  case action
    when 'rename-project' then
      update public.projects set name=payload->>'name' where id=project returning to_jsonb(projects) into result;
    when 'delete-project' then delete from public.projects where id=project;
    when 'grant' then
      insert into public.project_members(project_id,email,user_id,role)
      values(project,email_address,(select p.user_id from public.profiles p join auth.users u on u.id=p.user_id where p.email=email_address and lower(u.email)=email_address and u.email_confirmed_at is not null limit 1),payload->>'role');
    when 'remove' then
      if not exists(select 1 from public.project_members where project_id=project and email=email_address) then
        raise exception 'Member unavailable' using errcode='P0002';
      end if;
      if (select role from public.project_members where project_id=project and email=email_address and user_id is not null)='owner'
        and (select count(*) from public.project_members where project_id=project and role='owner' and user_id is not null)<=1 then
        raise exception 'The project must retain an active owner' using errcode='23514';
      end if;
      select user_id into target_user from public.project_members where project_id=project and email=email_address;
      update public.punch_items set assignee_id=null, version=version+1 where project_id=project and assignee_id=target_user;
      delete from public.project_members where project_id=project and email=email_address;
    when 'rename-member' then
      select user_id into target_user from public.project_members where project_id=project and email=email_address;
      if target_user is null then raise exception 'Member must sign in first' using errcode='P0002'; end if;
      -- Owners may set the name shown in their own project only.
      update public.project_members set display_name=payload->>'name' where project_id=project and email=email_address;
    when 'place', 'create' then
      if action='place' then
        if not exists (select 1 from public.sheets where id=(payload->>'sheetId')::uuid and project_id=project
            and page_count >= (payload->>'page')::integer) then
          raise exception 'Drawing or page unavailable' using errcode='P0002';
        end if;
        if issue.id is not null then
          select s.* into mark from public.stamps s join public.stamp_links l on l.stamp_id=s.id
            where l.item_id=requested_item and s.id=mark_id and s.sheet_id=(payload->>'sheetId')::uuid;
          if mark.id is null or issue.placement_request is distinct from payload then raise exception 'Issue ID already used' using errcode='23505'; end if;
          return to_jsonb(mark);
        end if;
      end if;
      insert into public.punch_items(id,project_id,title,description,room_location,category,placement_request)
      values(requested_item,project,payload->>'title',payload->>'description',payload->>'roomLocation',payload->>'category',case when action='place' then payload end);
      if action='place' then
        insert into public.stamps(id,sheet_id,stamp_type_id,page_number,x_coordinate,y_coordinate,coordinate_space)
        values(mark_id,(payload->>'sheetId')::uuid,(payload->>'typeId')::uuid,(payload->>'page')::int,
          (payload->>'x')::numeric,(payload->>'y')::numeric,'pdf-page-top-left-v1')
        returning * into mark;
        insert into public.stamp_links values(mark.id,requested_item);
        result := to_jsonb(mark);
      end if;
    when 'link' then
      if not exists(select 1 from public.stamps s join public.sheets d on d.id=s.sheet_id where s.id=mark_id and d.project_id=project)
         or (requested_item is not null and issue.id is null) then
        raise exception 'Stamp or item unavailable' using errcode='P0002';
      end if;
      if requested_item is null then delete from public.stamp_links where stamp_id=mark_id;
      else insert into public.stamp_links values(mark_id,requested_item) on conflict(stamp_id) do update set item_id=excluded.item_id;
      end if;
    when 'edit' then
      update public.punch_items set title=payload->>'title',description=payload->>'description',
        room_location=payload->>'roomLocation',category=payload->>'category',
        status=case when status='Completed' then 'Ready for Review' else status end, approval=null, version=version+1
        where id=requested_item;
    when 'assign' then
      target_user := (payload->>'assignee')::uuid;
      if target_user is not null and not exists(select 1 from public.project_members where project_id=project and user_id=target_user and role='contractor') then
        raise exception 'Choose a contractor in this project' using errcode='23514';
      end if;
      update public.punch_items set assignee_id=target_user,version=version+1 where id=requested_item;
    when 'status' then
      if payload->>'status' not in ('Open','In Progress','Ready for Review') then
        raise exception 'Invalid progress status' using errcode='23514';
      end if;
      update public.punch_items set status=payload->>'status',approval=null,version=version+1 where id=requested_item;
    when 'comment' then
      insert into public.issue_comments(item_id,author_id,author_name,body) values(requested_item,actor,actor_name,payload->>'text');
      update public.punch_items set version=version+1 where id=requested_item;
    when 'approve' then
      if actor_role <> 'owner' or issue.status <> 'Ready for Review' then raise exception 'Owner review required' using errcode='42501'; end if;
      update public.punch_items set status='Completed',approval=jsonb_build_object('approvedBy',jsonb_build_object('id',actor,'name',actor_name),
        'approvedAt',now(),'simulated',false),version=version+1 where id=requested_item;
    when 'finish-drawing', 'finish-attachment' then
      select * into upload from public.workspace_uploads where id=(payload->>'uploadId')::uuid and user_id=actor and project_id=project for update;
      if upload.id is null or upload.state='discarded' or
         (action='finish-drawing' and upload.kind<>'drawing') or
         (action='finish-attachment' and (upload.kind<>'attachment' or upload.item_id is distinct from requested_item)) then
        raise exception 'Upload unavailable' using errcode='P0002';
      end if;
      if upload.state='pending' then
        if action='finish-drawing' then
          insert into public.sheets(id,project_id,filename,storage_path,page_count) values(upload.id,project,upload.filename,upload.storage_path,(payload->>'pages')::int);
        else
          insert into public.issue_files values(upload.id,requested_item,upload.filename,upload.storage_path);
          update public.punch_items set version=version+1 where id=requested_item;
        end if;
        update public.workspace_uploads set state='ready' where id=upload.id;
      end if;
      if action='finish-drawing' then select to_jsonb(sheets)-'storage_path' into result from public.sheets where id=upload.id; end if;
    when 'remove-file' then
      delete from public.issue_files where id=(payload->>'uploadId')::uuid and issue_files.item_id=issue.id;
      if found then
        update public.workspace_uploads set state='discarded' where id=(payload->>'uploadId')::uuid;
        update public.punch_items set version=version+1 where id=issue.id;
      end if;
    else raise exception 'Unknown operation' using errcode='22023';
  end case;
  return result;
end;
$$;
alter table public.project_members add column display_name text check (char_length(btrim(display_name)) between 1 and 100);
revoke all on function public.workspace_write(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.workspace_write(uuid,uuid,text,jsonb) to service_role;

create function public.reserve_workspace_upload(actor uuid, project uuid, upload uuid, category text, item uuid,
  filename text, object_path text, byte_count integer)
returns void language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(81202408);
  if category='avatar' and not exists (select 1 from public.workspace_admins where user_id=actor)
    and not exists (select 1 from public.project_members where user_id=actor) then
    raise exception 'Project access is required to upload a profile photo' using errcode='42501';
  end if;
  if (select count(*) from public.workspace_uploads where user_id=actor and state='pending' and created_at>now()-interval '3 hours') >= 3
    or (select coalesce(sum(case when state='pending' then case when kind='drawing' then 10485760 else 2097152 end else bytes end),0) from public.workspace_uploads) + (case when category='drawing' then 10485760 else 2097152 end) > 800000000
    or (project is not null and (select coalesce(sum(case when state='pending' then case when kind='drawing' then 10485760 else 2097152 end else bytes end),0) from public.workspace_uploads where project_id=project) + (case when category='drawing' then 10485760 else 2097152 end) > 100000000) then
    raise exception 'Upload quota reached. Finish pending uploads or ask the project owner for help' using errcode='23514';
  end if;
  insert into public.workspace_uploads(id,project_id,user_id,item_id,kind,filename,storage_path,bytes)
    values(upload,project,actor,item,category,filename,object_path,byte_count);
end;
$$;
revoke all on function public.reserve_workspace_upload(uuid,uuid,uuid,text,uuid,text,text,integer) from public, anon, authenticated;
grant execute on function public.reserve_workspace_upload(uuid,uuid,uuid,text,uuid,text,text,integer) to service_role;
alter table public.project_members add constraint project_member_profile_fk foreign key (user_id) references public.profiles(user_id);

create function public.bind_workspace_user(actor uuid, address text)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.profiles(user_id,email,name) values(actor,address,left(split_part(address,'@',1),100))
    on conflict (user_id) do update set email=excluded.email;
  update public.project_members m set user_id=actor where m.email=address and m.user_id is null
    and not exists(select 1 from public.project_members existing where existing.project_id=m.project_id and existing.user_id=actor);
end;
$$;
create function public.set_workspace_avatar(actor uuid, upload uuid)
returns void language plpgsql set search_path = '' as $$
declare previous text;
  photo public.workspace_uploads;
begin
  select avatar_path into previous from public.profiles where user_id=actor for update;
  if not found then raise exception 'Profile unavailable' using errcode='P0002'; end if;
  if upload is not null then
    if not exists (select 1 from public.workspace_admins where user_id=actor)
      and not exists (select 1 from public.project_members where user_id=actor) then
      raise exception 'Project access is required to upload a profile photo' using errcode='42501';
    end if;
    select * into photo from public.workspace_uploads where id=upload and user_id=actor and kind='avatar' and state='pending' for update;
    if photo.id is null then raise exception 'Photo unavailable' using errcode='P0002'; end if;
    update public.workspace_uploads set state='ready' where id=upload;
  end if;
  update public.profiles set avatar_path=photo.storage_path where user_id=actor;
  update public.workspace_uploads set state='discarded' where storage_path=previous;
end;
$$;
revoke all on function public.bind_workspace_user(uuid,text), public.set_workspace_avatar(uuid,uuid) from public, anon, authenticated;
grant execute on function public.bind_workspace_user(uuid,text), public.set_workspace_avatar(uuid,uuid) to service_role;
commit;
