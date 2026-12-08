begin;
create table public.item_activity (
  id bigint generated always as identity primary key,
  item_id uuid not null references public.punch_items(id) on delete cascade,
  actor_id uuid references auth.users(id),
  occurred_at timestamptz not null default now(),
  kind text not null check (kind in ('snapshot','assignment','status','approval')),
  previous_value jsonb,
  next_value jsonb
);
create index item_activity_item_idx on public.item_activity(item_id,id);
alter table public.item_activity enable row level security;
revoke all on public.item_activity from public, anon, authenticated;
grant select,insert on public.item_activity to service_role;

insert into public.item_activity(item_id,kind,next_value)
select id,'snapshot',jsonb_build_object('assignee',assignee_id,'status',status,'approval',approval)
from public.punch_items;

create function public.record_item_activity() returns trigger
language plpgsql set search_path = '' as $$
declare actor uuid := nullif(current_setting('punch_list.actor',true),'')::uuid;
begin
  if old.assignee_id is distinct from new.assignee_id then
    insert into public.item_activity(item_id,actor_id,kind,previous_value,next_value)
    values(new.id,actor,'assignment',to_jsonb(old.assignee_id),to_jsonb(new.assignee_id));
  end if;
  if old.status is distinct from new.status then
    insert into public.item_activity(item_id,actor_id,kind,previous_value,next_value)
    values(new.id,actor,'status',to_jsonb(old.status),to_jsonb(new.status));
  end if;
  if old.approval is distinct from new.approval then
    insert into public.item_activity(item_id,actor_id,kind,previous_value,next_value)
    values(new.id,actor,'approval',old.approval,new.approval);
  end if;
  return new;
end;
$$;
create trigger record_item_activity after update of assignee_id,status,approval on public.punch_items
for each row execute function public.record_item_activity();

alter table public.issue_comments
  add column parent_id uuid references public.issue_comments(id),
  add column version integer not null default 1,
  add column changed_by text,
  add column removed boolean not null default false;

create table public.comment_revisions (
  comment_id uuid not null references public.issue_comments(id) on delete cascade,
  version integer not null,
  body text not null,
  actor_id uuid not null references auth.users(id),
  actor_name text not null,
  occurred_at timestamptz not null default now(),
  operation text not null check (operation in ('post','edit','remove')),
  reason text,
  primary key(comment_id,version)
);
alter table public.comment_revisions enable row level security;
revoke all on public.comment_revisions from public,anon,authenticated;
grant select,insert on public.comment_revisions to service_role;
insert into public.comment_revisions(comment_id,version,body,actor_id,actor_name,occurred_at,operation)
select id,version,body,author_id,author_name,created_at,'post' from public.issue_comments;

create function public.write_issue_comment(actor uuid, project uuid, action text, payload jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  issue public.punch_items;
  entry public.issue_comments;
  actor_role text;
  display_name text;
  parent uuid := (payload->>'parentId')::uuid;
  comment_id uuid := coalesce((payload->>'commentId')::uuid,gen_random_uuid());
  content text := btrim(payload->>'text');
  reason text := nullif(btrim(payload->>'reason'),'');
begin
  perform 1 from public.projects where id=project for update;
  select m.role,coalesce(m.display_name,p.name) into actor_role,display_name
  from public.project_members m join public.profiles p on p.user_id=m.user_id
  where m.project_id=project and m.user_id=actor;
  if actor_role is null then raise exception 'Project access required' using errcode='42501'; end if;
  select * into issue from public.punch_items where project_id=project and id=(payload->>'itemId')::uuid;
  if not found then raise exception 'Item unavailable' using errcode='P0002'; end if;
  if actor_role='contractor' and (issue.assignee_id is distinct from actor or issue.status='Completed') then
    raise exception 'This item is read-only for your account' using errcode='42501';
  end if;
  select * into entry from public.issue_comments where id=comment_id and item_id=issue.id;
  if action='comment' then
    if found then
      if entry.author_id=actor and entry.parent_id is not distinct from parent and exists(
        select 1 from public.comment_revisions r where r.comment_id=entry.id and r.version=1 and r.body=content
      ) then return '{}'::jsonb; end if;
      raise exception 'Comment ID already used' using errcode='23505';
    end if;
    if parent is not null and not exists(select 1 from public.issue_comments where id=parent and item_id=issue.id) then
      raise exception 'Parent comment unavailable' using errcode='P0002';
    end if;
    insert into public.issue_comments(id,item_id,author_id,author_name,body,parent_id)
      values(comment_id,issue.id,actor,display_name,content,parent) returning * into entry;
  else
    if not found then raise exception 'Comment unavailable' using errcode='P0002'; end if;
    if entry.author_id<>actor and actor_role<>'owner' then raise exception 'Cannot change another author’s comment' using errcode='42501'; end if;
    if entry.author_id<>actor and reason is null then raise exception 'Enter a moderation reason' using errcode='22023'; end if;
    if length(reason)>500 then raise exception 'Moderation reason is too long' using errcode='22023'; end if;
    if entry.removed or entry.version is distinct from (payload->>'commentVersion')::integer then
      raise exception 'This comment changed. Reload and try again' using errcode='40001';
    end if;
    update public.issue_comments set body=case when action='remove-comment' then 'Comment removed' else content end,
      removed=(action='remove-comment'),changed_by=display_name,version=version+1
      where id=entry.id returning * into entry;
  end if;
  insert into public.comment_revisions(comment_id,version,body,actor_id,actor_name,operation,reason)
    values(entry.id,entry.version,entry.body,actor,display_name,
      case action when 'comment' then 'post' when 'edit-comment' then 'edit' else 'remove' end,reason);
  if action='comment' then update public.punch_items set version=version+1 where id=issue.id; end if;
  return '{}'::jsonb;
end;
$$;
revoke all on function public.write_issue_comment(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.write_issue_comment(uuid,uuid,text,jsonb) to service_role;

alter table public.sheets add column sheet_number bigint;
with numbered as (select id,row_number() over(partition by project_id order by created_at,id) as number from public.sheets)
update public.sheets s set sheet_number=n.number from numbered n where n.id=s.id;
alter table public.sheets alter column sheet_number set not null;
alter table public.sheets add unique(project_id,sheet_number);
alter table public.projects add column description text not null default '', add column location text not null default '';
alter table public.projects add column next_sheet_number bigint not null default 1;
update public.projects p set next_sheet_number=coalesce((select max(s.sheet_number)+1 from public.sheets s where s.project_id=p.id),1);
create function public.allocate_sheet_number() returns trigger language plpgsql set search_path='' as $$
begin
  update public.projects set next_sheet_number=next_sheet_number+1 where id=new.project_id
    returning next_sheet_number-1 into new.sheet_number;
  return new;
end;
$$;
create trigger allocate_sheet_number before insert on public.sheets for each row execute function public.allocate_sheet_number();

alter table public.workspace_uploads add column draft_id uuid;
alter table public.issue_files add column uploader_id uuid references auth.users(id), add column media_type text;
alter table public.workspace_uploads add column media_type text;
alter table public.profiles add column walkthrough_version integer not null default 0;

create function public.reserve_issue_photo(actor uuid, project uuid, upload uuid, draft uuid, filename text, object_path text, byte_count integer)
returns void language plpgsql set search_path='' as $$
begin
  perform 1 from public.projects where id=project for update;
  if not exists(select 1 from public.project_members where project_id=project and user_id=actor and role in ('owner','architect')) then
    raise exception 'Project manager access required' using errcode='42501';
  end if;
  perform public.reserve_workspace_upload(actor,project,upload,'attachment',null,filename,object_path,byte_count);
  update public.workspace_uploads set draft_id=draft where id=upload;
end;
$$;
revoke all on function public.reserve_issue_photo(uuid,uuid,uuid,uuid,text,text,integer) from public,anon,authenticated;
grant execute on function public.reserve_issue_photo(uuid,uuid,uuid,uuid,text,text,integer) to service_role;

create table public.project_issue_labels (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  kind text not null check(kind in ('location','category')),
  key text not null,
  label text not null,
  unique(project_id,kind,key)
);
alter table public.project_issue_labels enable row level security;
revoke all on public.project_issue_labels from public,anon,authenticated;
grant select,insert,update on public.project_issue_labels to service_role;
create function public.issue_label_key(value text) returns text language sql immutable set search_path='' as $$
  select lower(btrim(regexp_replace(normalize(value, NFKC),'[[:space:]]+',' ','g')));
$$;
insert into public.project_issue_labels(project_id,kind,key,label)
select distinct on (i.project_id, v.kind, public.issue_label_key(v.label))
  i.project_id,v.kind,public.issue_label_key(v.label),btrim(v.label)
from public.punch_items i cross join lateral (values ('location',i.room_location),('category',i.category)) v(kind,label)
where public.issue_label_key(v.label) <> ''
order by i.project_id,v.kind,public.issue_label_key(v.label),i.created_at,i.id;

create function public.canonical_issue_label(project uuid, kind text, input text)
returns text language plpgsql set search_path='' as $$
declare label_key text := public.issue_label_key(input);
declare label_value text;
begin
  if coalesce(label_key,'')='' then return ''; end if;
  insert into public.project_issue_labels(project_id,kind,key,label) values(project,kind,label_key,btrim(input))
    on conflict on constraint project_issue_labels_project_id_kind_key_key do nothing;
  select l.label into label_value from public.project_issue_labels l
    where l.project_id=project and l.kind=canonical_issue_label.kind and l.key=label_key;
  return label_value;
end;
$$;
revoke all on function public.canonical_issue_label(uuid,text,text) from public,anon,authenticated;
grant execute on function public.canonical_issue_label(uuid,text,text) to service_role;

create function public.apply_issue_labels() returns trigger language plpgsql set search_path='' as $$
begin
  new.room_location := public.canonical_issue_label(new.project_id,'location',new.room_location);
  new.category := public.canonical_issue_label(new.project_id,'category',new.category);
  return new;
end;
$$;
create trigger apply_issue_labels before insert or update of room_location,category on public.punch_items
for each row execute function public.apply_issue_labels();
update public.punch_items set room_location=room_location,category=category;

create or replace function public.workspace_write(actor uuid, project uuid, action text, payload jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare target public.project_members;
declare requested_role text := payload->>'role';
declare placed jsonb;
declare issue_id uuid;
declare photo_id uuid;
declare initial_assignment uuid;
declare photo public.workspace_uploads;
begin
  perform pg_catalog.set_config('punch_list.actor',actor::text,true);
  if action='grant' then
    return public.grant_project_access(actor,project,payload);
  end if;
  if action in ('comment','edit-comment','remove-comment') then
    return public.write_issue_comment(actor,project,action,payload);
  end if;
  if action in ('delete-sheet','delete-project') then
    perform 1 from public.projects where id=project for update;
    if not exists(select 1 from public.project_members where project_id=project and user_id=actor and role='owner') then
      raise exception 'Project owner access required' using errcode='42501';
    end if;
    if action='delete-sheet' then
      update public.workspace_uploads set state='discarded'
        where project_id=project and id=(payload->>'sheetId')::uuid and kind='drawing';
      delete from public.sheets where project_id=project and id=(payload->>'sheetId')::uuid;
      if not found then raise exception 'Drawing unavailable' using errcode='P0002'; end if;
    else
      update public.workspace_uploads set state='discarded',project_id=null where project_id=project;
      delete from public.sheets where project_id=project;
      delete from public.projects where id=project;
    end if;
    return '{}'::jsonb;
  end if;
  if action in ('place','create') and payload ? 'initial' then
    perform 1 from public.projects where id=project for update;
    issue_id := (payload->>'itemId')::uuid;
    if action='place' and exists(select 1 from public.punch_items where id=issue_id and project_id=project) then
      return public.workspace_write_base(actor,project,action,payload);
    end if;
    placed := public.workspace_write_base(actor,project,action,payload);
    initial_assignment := (payload->'initial'->>'assignee')::uuid;
    if initial_assignment is not null then
      perform public.workspace_write_base(actor,project,'assign',jsonb_build_object('itemId',issue_id,'version',1,'assignee',initial_assignment));
    end if;
    if coalesce(payload->'initial'->>'comment','')<>'' then
      perform public.write_issue_comment(actor,project,'comment',jsonb_build_object('itemId',issue_id,
        'commentId',payload->'initial'->>'commentId','text',payload->'initial'->>'comment'));
    end if;
    for photo_id in select value::text::uuid from jsonb_array_elements_text(coalesce(payload->'initial'->'photos','[]'::jsonb)) as x(value)
    loop
      select * into photo from public.workspace_uploads where id=photo_id and draft_id=issue_id and project_id=project
        and user_id=actor and kind='attachment' and state='ready' and item_id is null for update;
      if not found then raise exception 'Issue photo unavailable' using errcode='P0002'; end if;
      insert into public.issue_files(id,item_id,filename,storage_path,uploader_id,media_type)
        values(photo.id,issue_id,photo.filename,photo.storage_path,actor,photo.media_type);
      update public.workspace_uploads set item_id=issue_id,draft_id=null where id=photo.id;
    end loop;
    return placed;
  end if;
  if action='change-role' then
    perform 1 from public.projects where id=project for update;
    if not exists(select 1 from public.project_members where project_id=project and user_id=actor and role='owner') then
      raise exception 'Project owner access required' using errcode='42501';
    end if;
    if requested_role is null or requested_role not in ('owner','architect','contractor') then
      raise exception 'Choose a valid project role' using errcode='22023';
    end if;
    select * into target from public.project_members where project_id=project and email=lower(btrim(payload->>'email'));
    if not found then raise exception 'Member unavailable' using errcode='P0002'; end if;
    if target.role='owner' and target.user_id is not null and requested_role<>'owner'
      and (select count(*) from public.project_members where project_id=project and role='owner' and user_id is not null)<=1 then
      raise exception 'The project must retain an active owner' using errcode='23514';
    end if;
    if target.role='contractor' and requested_role<>'contractor' then
      update public.punch_items set assignee_id=null,version=version+1
      where project_id=project and assignee_id=target.user_id and status<>'Completed';
    end if;
    update public.project_members set role=requested_role where project_id=project and email=target.email;
    return '{}'::jsonb;
  end if;
  placed := public.workspace_write_base(actor,project,action,payload);
  if action in ('create-project','rename-project') then
    update public.projects set description=coalesce(payload->>'description',description),location=coalesce(payload->>'location',location)
      where id=(placed->>'id')::uuid
      returning jsonb_build_object('id',id,'name',name,'description',description,'location',location,'role','owner') into placed;
  end if;
  if action='finish-attachment' and payload ? 'mediaType' then
    update public.issue_files set uploader_id=actor,media_type=payload->>'mediaType' where id=(payload->>'uploadId')::uuid;
  end if;
  return placed;
end;
$$;
commit;
