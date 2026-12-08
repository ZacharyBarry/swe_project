begin;

alter function public.workspace_write(uuid,uuid,text,jsonb) rename to workspace_write_base;

create function public.grant_project_access(actor uuid, project uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  address text := lower(btrim(payload->>'email'));
  requested_role text := payload->>'role';
  target_id uuid;
  saved public.project_members;
begin
  perform 1 from public.projects where id=project for update;
  if not exists(select 1 from public.project_members where project_id=project and user_id=actor and role='owner') then
    raise exception 'Project owner access required' using errcode='42501';
  end if;
  if address is null or address = '' or requested_role is null or requested_role not in ('owner','architect','contractor') then
    raise exception 'Enter an email and project role' using errcode='22023';
  end if;

  select id into target_id from auth.users
    where lower(email)=address and email_confirmed_at is not null
      and (payload->>'verifiedUserId' is null or id=(payload->>'verifiedUserId')::uuid)
    order by id limit 1;

  if target_id is not null then
    insert into public.profiles(user_id,email,name)
      values(target_id,address,left(split_part(address,'@',1),100))
      on conflict (user_id) do nothing;
  end if;

  select * into saved from public.project_members
    where project_id=project and (email=address or (target_id is not null and user_id=target_id))
    order by (user_id is not null) desc limit 1;
  if not found then
    insert into public.project_members(project_id,email,user_id,role)
      values(project,address,target_id,requested_role) returning * into saved;
    return jsonb_build_object('email',saved.email,'role',saved.role,'pending',saved.user_id is null,'existing',false,'self',false);
  end if;
  if saved.user_id is null and target_id is not null then
    update public.project_members set user_id=target_id
      where project_id=project and email=saved.email returning * into saved;
  end if;
  return jsonb_build_object('email',saved.email,'role',saved.role,'pending',saved.user_id is null,
    'existing',true,'self',coalesce(saved.user_id=actor,false));
end;
$$;

create function public.workspace_write(actor uuid, project uuid, action text, payload jsonb)
returns jsonb language plpgsql set search_path = '' as $$
begin
  if action='grant' then
    return public.grant_project_access(actor,project,payload);
  end if;
  return public.workspace_write_base(actor,project,action,payload);
end;
$$;

revoke all on function public.grant_project_access(uuid,uuid,jsonb),
  public.workspace_write(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.grant_project_access(uuid,uuid,jsonb),
  public.workspace_write(uuid,uuid,text,jsonb) to service_role;
commit;
