-- Phase 1. Additive family authorization; old profile/record IDs and text remain intact.
-- Apply through the migration runner only, after a staging backup and the earlier migrations.
begin;
create schema care_private;
revoke all on schema care_private from public, anon;
grant usage on schema care_private to authenticated;

create table public.care_user_profiles (
  id uuid primary key references auth.users(id),
  name text not null default '' check (char_length(name) <= 80),
  phone text not null default '' check (char_length(phone) <= 40),
  preferred_language text not null default 'zh-TW' check (preferred_language in ('zh-TW','nan','hak','en','id','vi','th','fil')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create function care_private.stamp_user_profile() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op='UPDATE' then new.id:=old.id; new.created_at:=old.created_at;
  else new.created_at:=now(); end if;
  new.updated_at:=now(); return new;
end;
$$;
revoke all on function care_private.stamp_user_profile() from public,anon,authenticated;
create trigger stamp_care_user_profile before insert or update on public.care_user_profiles for each row execute function care_private.stamp_user_profile();
-- Email remains authoritative in auth.users; no public email directory or second login system.
create table public.care_families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_by uuid not null references auth.users(id),
  legacy_owner_id uuid unique references auth.users(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.care_family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.care_families(id),
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('admin','member','caregiver')),
  status text not null check (status in ('invited','active','revoked')),
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (family_id,user_id), unique (id,family_id,user_id)
);
create index care_members_user_idx on public.care_family_members(user_id,status,family_id);
alter table public.elderly_profiles
  add column family_id uuid references public.care_families(id),
  add column gender text check (gender in ('female','male','other','undisclosed')),
  add column photo_path text check (char_length(photo_path) <= 500),
  add constraint elderly_family_identity unique (id,family_id);

-- One private family per legacy owner. Do not infer relationships from free-text rosters.
insert into public.care_families(name,created_by,legacy_owner_id)
  select '我的照護家庭',user_id,user_id from public.elderly_profiles group by user_id;
insert into public.care_family_members(family_id,user_id,role,status)
  select id,created_by,'admin','active' from public.care_families;
-- This metadata backfill must not modify legacy updated_at or any original profile field.
alter table public.elderly_profiles disable trigger stamp_elderly_profile_update;
update public.elderly_profiles p set family_id=f.id from public.care_families f where f.legacy_owner_id=p.user_id;
alter table public.elderly_profiles enable trigger stamp_elderly_profile_update;
alter table public.elderly_profiles alter column family_id set not null;
create index elderly_family_idx on public.elderly_profiles(family_id,archived_at,id);

create table public.elder_family_access (
  id uuid primary key default gen_random_uuid(),
  elderly_profile_id uuid not null,
  family_id uuid not null,
  member_id uuid not null,
  user_id uuid not null,
  granted_at timestamptz not null default now(), revoked_at timestamptz,
  unique (elderly_profile_id,member_id),
  foreign key (elderly_profile_id,family_id) references public.elderly_profiles(id,family_id),
  foreign key (member_id,family_id,user_id) references public.care_family_members(id,family_id,user_id)
);
create table public.elder_caregivers (
  id uuid primary key default gen_random_uuid(),
  elderly_profile_id uuid not null, family_id uuid not null,
  member_id uuid not null, caregiver_user_id uuid not null,
  assigned_at timestamptz not null default now(), revoked_at timestamptz,
  unique (elderly_profile_id,member_id),
  foreign key (elderly_profile_id,family_id) references public.elderly_profiles(id,family_id),
  foreign key (member_id,family_id,caregiver_user_id) references public.care_family_members(id,family_id,user_id)
);
create index elder_member_access_idx on public.elder_family_access(user_id,elderly_profile_id) where revoked_at is null;
create index elder_caregiver_access_idx on public.elder_caregivers(caregiver_user_id,elderly_profile_id) where revoked_at is null;

create function care_private.family_role(fid uuid) returns text
language sql volatile security definer set search_path='' as $$
  select role from public.care_family_members where family_id=fid and user_id=auth.uid() and status='active'
$$;
create function care_private.is_admin(fid uuid) returns boolean
language sql volatile security definer set search_path='' as $$
  select coalesce(care_private.family_role(fid)='admin',false)
$$;
create function care_private.can_access_elder(eid uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.elderly_profiles p join public.care_family_members m
    on m.family_id=p.family_id and m.user_id=auth.uid() and m.status='active'
    where p.id=eid and (m.role='admin' or (p.archived_at is null and (
      (m.role='member' and exists(select 1 from public.elder_family_access a where a.elderly_profile_id=p.id and a.member_id=m.id and a.revoked_at is null))
      or (m.role='caregiver' and exists(select 1 from public.elder_caregivers a where a.elderly_profile_id=p.id and a.member_id=m.id and a.revoked_at is null))))))
$$;
create function care_private.can_manage_elder(eid uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.elderly_profiles p where p.id=eid and care_private.is_admin(p.family_id))
$$;
create function care_private.can_contribute(eid uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.elderly_profiles p where p.id=eid and p.archived_at is null
    and care_private.can_access_elder(p.id) and care_private.family_role(p.family_id) in ('admin','caregiver'))
$$;
create function care_private.can_read_full_profile(eid uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.elderly_profiles p where p.id=eid and care_private.can_access_elder(p.id)
    and care_private.family_role(p.family_id) in ('admin','member'))
$$;

-- Security-definer helpers are necessary to avoid recursive membership RLS, not to trust JWT roles.
-- Check live memberships every statement so an old, otherwise valid JWT cannot retain revoked access.
revoke all on all functions in schema care_private from public,anon,authenticated;
grant execute on function care_private.family_role(uuid), care_private.is_admin(uuid),
  care_private.can_access_elder(uuid), care_private.can_manage_elder(uuid),
  care_private.can_contribute(uuid), care_private.can_read_full_profile(uuid) to authenticated;

create table public.care_audit_events (
  id uuid primary key default gen_random_uuid(), family_id uuid not null references public.care_families(id),
  elderly_profile_id uuid, resource_type text not null, resource_id uuid not null,
  action text not null check (action in ('INSERT','UPDATE','DELETE')),
  actor_user_id uuid, before_data jsonb, after_data jsonb,
  occurred_at timestamptz not null default now()
);
create index care_audit_family_time_idx on public.care_audit_events(family_id,occurred_at desc,id);
create function care_private.audit_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare prior jsonb; following jsonb; row_data jsonb; eid uuid; fid uuid;
begin
  if tg_op <> 'INSERT' then prior:=to_jsonb(old); end if;
  if tg_op <> 'DELETE' then following:=to_jsonb(new); end if;
  row_data:=coalesce(following,prior);
  if tg_table_name='elderly_profiles' then eid:=(row_data->>'id')::uuid;
  else eid:=(row_data->>'elderly_profile_id')::uuid; end if;
  fid:=(row_data->>'family_id')::uuid;
  if fid is null then select family_id into fid from public.elderly_profiles where id=eid; end if;
  insert into public.care_audit_events(family_id,elderly_profile_id,resource_type,resource_id,action,actor_user_id,before_data,after_data)
    values(fid,eid,tg_table_name,(row_data->>'id')::uuid,tg_op,auth.uid(),prior,following);
  return coalesce(new,old);
end;
$$;
revoke all on function care_private.audit_change() from public,anon,authenticated;

-- Mutating family membership/grants is RPC-only: no client can self-promote or reactivate itself.
create function public.create_care_family(p_name text) returns public.care_families
language plpgsql security definer set search_path='' as $$
declare f public.care_families;
begin
  if auth.uid() is null then raise insufficient_privilege using message='Sign in required'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 80 then raise check_violation using message='Invalid family name'; end if;
  insert into public.care_families(name,created_by) values(btrim(p_name),auth.uid()) returning * into f;
  insert into public.care_family_members(family_id,user_id,role,status) values(f.id,auth.uid(),'admin','active');
  return f;
end;
$$;
create function public.invite_care_family_member(p_family_id uuid,p_user_id uuid,p_role text) returns public.care_family_members
language plpgsql security definer set search_path='' as $$
declare m public.care_family_members;
begin
  perform 1 from public.care_families where id=p_family_id for update;
  if not care_private.is_admin(p_family_id) then raise insufficient_privilege using message='Not permitted'; end if;
  if p_role is null or p_role not in ('admin','member','caregiver') then raise check_violation using message='Invalid role'; end if;
  if not exists(select 1 from auth.users where id=p_user_id) then raise check_violation using message='Invalid invitation target'; end if;
  select * into m from public.care_family_members where family_id=p_family_id and user_id=p_user_id;
  if found and m.status='active' then raise unique_violation using message='Already active'; end if;
  insert into public.care_family_members(family_id,user_id,role,status,invited_by)
    values(p_family_id,p_user_id,p_role,'invited',auth.uid())
    on conflict(family_id,user_id) do update set role=excluded.role,status='invited',invited_by=auth.uid(),updated_at=now()
    returning * into m;
  return m;
end;
$$;
create function public.respond_care_invitation(p_member_id uuid,p_accept boolean) returns public.care_family_members
language plpgsql security definer set search_path='' as $$
declare m public.care_family_members; fid uuid;
begin
  select family_id into fid from public.care_family_members where id=p_member_id;
  perform 1 from public.care_families where id=fid for update;
  if auth.uid() is null or p_accept is null then raise insufficient_privilege using message='Not permitted'; end if;
  update public.care_family_members set status=case when p_accept then 'active' else 'revoked' end,updated_at=now()
    where id=p_member_id and user_id=auth.uid() and status='invited' returning * into m;
  if not found then raise insufficient_privilege using message='Not permitted'; end if;
  return m;
end;
$$;
create function public.revoke_care_family_member(p_member_id uuid) returns public.care_family_members
language plpgsql security definer set search_path='' as $$
declare m public.care_family_members; fid uuid;
begin
  select family_id into fid from public.care_family_members where id=p_member_id;
  perform 1 from public.care_families where id=fid for update;
  if not care_private.is_admin(fid) then raise insufficient_privilege using message='Not permitted'; end if;
  select * into m from public.care_family_members where id=p_member_id;
  if m.role='admin' and m.status='active' and (select count(*) from public.care_family_members where family_id=fid and role='admin' and status='active')<=1
    then raise check_violation using message='Last administrator cannot be revoked'; end if;
  update public.care_family_members set status='revoked',updated_at=now() where id=m.id returning * into m;
  update public.elder_family_access set revoked_at=now() where member_id=m.id and revoked_at is null;
  update public.elder_caregivers set revoked_at=now() where member_id=m.id and revoked_at is null;
  return m;
end;
$$;
create function public.set_care_elder_access(p_elder_id uuid,p_member_id uuid,p_allowed boolean) returns void
language plpgsql security definer set search_path='' as $$
declare m public.care_family_members; fid uuid;
begin
  select family_id into fid from public.elderly_profiles where id=p_elder_id;
  perform 1 from public.care_families where id=fid for update;
  if not care_private.is_admin(fid) then raise insufficient_privilege using message='Not permitted'; end if;
  select * into m from public.care_family_members where id=p_member_id and family_id=fid and status='active';
  if not found or m.role not in ('member','caregiver') or p_allowed is null then raise check_violation using message='Invalid grant target'; end if;
  if m.role='member' then
    insert into public.elder_family_access(elderly_profile_id,family_id,member_id,user_id,revoked_at)
      values(p_elder_id,fid,m.id,m.user_id,case when p_allowed then null else now() end)
      on conflict(elderly_profile_id,member_id) do update set revoked_at=excluded.revoked_at,granted_at=now();
  else
    insert into public.elder_caregivers(elderly_profile_id,family_id,member_id,caregiver_user_id,revoked_at)
      values(p_elder_id,fid,m.id,m.user_id,case when p_allowed then null else now() end)
      on conflict(elderly_profile_id,member_id) do update set revoked_at=excluded.revoked_at,assigned_at=now();
  end if;
end;
$$;

-- Limited projection for assigned caregivers: never exposes private emergency/legacy background fields.
create function public.list_care_elders(p_family_id uuid default null,p_elder_id uuid default null,p_limit integer default 20,p_offset integer default 0)
returns table(id uuid,family_id uuid,name text,birth_date date,gender text,photo_path text,care_notes text,
  chronic_conditions text[],allergy_status text,allergies text,medication_allergy_status text,medication_allergies text[],
  medication_allergy_confirmed boolean,mobility_notes text,dietary_notes text,updated_at timestamptz)
language sql stable security definer set search_path='' as $$
  select p.id,p.family_id,p.name,p.birth_date,p.gender,p.photo_path,p.care_notes,p.chronic_conditions,p.allergy_status,p.allergies,
    p.medication_allergy_status,p.medication_allergies,p.medication_allergy_confirmed,p.mobility_notes,p.dietary_notes,p.updated_at
  from public.elderly_profiles p where p.archived_at is null and care_private.can_access_elder(p.id)
    and (p_family_id is null or p.family_id=p_family_id) and (p_elder_id is null or p.id=p_elder_id)
  order by p.created_at,p.id limit greatest(1,least(coalesce(p_limit,20),100)) offset greatest(0,least(coalesce(p_offset,0),10000))
$$;

create function care_private.prepare_elder_family() returns trigger
language plpgsql security definer set search_path='' as $$
declare f public.care_families;
begin
  if tg_op='UPDATE' then
    if new.family_id is distinct from old.family_id then raise check_violation using message='Family identity is immutable'; end if;
    return new;
  end if;
  if auth.uid() is null or new.user_id is distinct from auth.uid() then raise insufficient_privilege using message='Not permitted'; end if;
  if new.family_id is null then
    insert into public.care_families(name,created_by,legacy_owner_id) values('我的照護家庭',auth.uid(),auth.uid())
      on conflict(legacy_owner_id) do update set legacy_owner_id=excluded.legacy_owner_id returning * into f;
    insert into public.care_family_members(family_id,user_id,role,status) values(f.id,auth.uid(),'admin','active')
      on conflict(family_id,user_id) do nothing;
    new.family_id:=f.id;
  end if;
  if not care_private.is_admin(new.family_id) then raise insufficient_privilege using message='Not permitted'; end if;
  return new;
end;
$$;
revoke all on function care_private.prepare_elder_family() from public,anon,authenticated;
create trigger prepare_elder_family before insert or update on public.elderly_profiles for each row execute function care_private.prepare_elder_family();

alter table public.care_daily_records
  add column created_by uuid references auth.users(id),
  add column event_time timestamptz,
  add column structured_data jsonb not null default '{}' check (jsonb_typeof(structured_data)='object' and octet_length(structured_data::text)<=16000),
  add column source text not null default 'manual' check (source in ('manual','voice')),
  add column archived_at timestamptz,
  add column version integer not null default 1 check (version>0);
alter table public.care_daily_records disable trigger stamp_daily_care_update;
update public.care_daily_records set created_by=user_id;
alter table public.care_daily_records enable trigger stamp_daily_care_update;
alter table public.care_daily_records alter column created_by set not null;
alter table public.care_daily_records drop constraint care_daily_records_category_check;
alter table public.care_daily_records add constraint care_daily_records_category_check check
  (category in ('general','meals','water','medication','sleep','discomfort','activity','incident','meal','toilet','vital_sign','other'));
-- Legacy dates have no exact time: do not fabricate event_time during backfill.
create function care_private.prepare_daily_record() returns trigger
language plpgsql security definer set search_path='' as $$
declare owner_id uuid;
begin
  if tg_op='INSERT' then
    if not care_private.can_contribute(new.elderly_profile_id) then raise insufficient_privilege using message='Not permitted'; end if;
    select user_id into owner_id from public.elderly_profiles where id=new.elderly_profile_id;
    new.user_id:=owner_id; new.created_by:=auth.uid(); new.created_at:=now(); new.version:=1;
  else
    if new.created_by is distinct from old.created_by or new.elderly_profile_id<>old.elderly_profile_id or new.user_id<>old.user_id
      or new.id<>old.id then raise check_violation using message='Record identity is immutable'; end if;
    new.version:=old.version+1;
  end if;
  if new.event_time is not null and (new.event_time>now()+interval '5 minutes' or (new.event_time at time zone 'Asia/Taipei')::date<>new.record_date)
    then raise check_violation using message='Invalid event time'; end if;
  new.updated_at:=now();
  return new;
end;
$$;
revoke all on function care_private.prepare_daily_record() from public,anon,authenticated;
create trigger prepare_daily_record before insert or update on public.care_daily_records for each row execute function care_private.prepare_daily_record();
create index care_daily_shared_idx on public.care_daily_records(elderly_profile_id,record_date desc,id) where archived_at is null;

drop policy "Owners read elderly profiles" on public.elderly_profiles;
drop policy "Owners create elderly profiles" on public.elderly_profiles;
drop policy "Owners update elderly profiles" on public.elderly_profiles;
-- The direct family check also covers INSERT RETURNING before a new row is visible to ID lookups.
create policy "Authorized full profiles" on public.elderly_profiles for select to authenticated using (care_private.is_admin(family_id) or care_private.can_read_full_profile(id));
create policy "Family admins create profiles" on public.elderly_profiles for insert to authenticated with check (user_id=auth.uid() and care_private.is_admin(family_id));
create policy "Family admins update profiles" on public.elderly_profiles for update to authenticated using (care_private.is_admin(family_id)) with check (care_private.is_admin(family_id));
drop policy "Owners read daily care" on public.care_daily_records;
drop policy "Owners create daily care" on public.care_daily_records;
drop policy "Owners update daily care" on public.care_daily_records;
create policy "Authorized daily read" on public.care_daily_records for select to authenticated using (care_private.can_access_elder(elderly_profile_id));
create policy "Authorized daily create" on public.care_daily_records for insert to authenticated with check (care_private.can_contribute(elderly_profile_id) and created_by=auth.uid());
create policy "Authorized daily edit" on public.care_daily_records for update to authenticated
  using (care_private.can_contribute(elderly_profile_id) and (created_by=auth.uid() or care_private.can_manage_elder(elderly_profile_id)))
  with check (care_private.can_contribute(elderly_profile_id) and (created_by=auth.uid() or care_private.can_manage_elder(elderly_profile_id)));

-- Existing roster is not a membership system. Keep it admin-only and never grant access by name.
drop policy "Owners read care team" on public.care_team_members;
drop policy "Owners create care team" on public.care_team_members;
drop policy "Owners update care team" on public.care_team_members;
create policy "Admins read legacy team" on public.care_team_members for select to authenticated using (care_private.can_manage_elder(elderly_profile_id));
create policy "Admins create legacy team" on public.care_team_members for insert to authenticated with check (care_private.can_manage_elder(elderly_profile_id));
create policy "Admins update legacy team" on public.care_team_members for update to authenticated using (care_private.can_manage_elder(elderly_profile_id)) with check (care_private.can_manage_elder(elderly_profile_id));
-- Legacy arrangement write validators remain owner-based in Phase 1. Add a membership guard,
-- not another permissive policy that would accidentally OR with the existing owner policies.
create policy "Arrangement membership guard" on public.care_arrangements as restrictive for all to authenticated
  using (care_private.can_manage_elder(elderly_profile_id)) with check (care_private.can_manage_elder(elderly_profile_id));
create policy "Report membership guard" on public.care_arrangement_reports as restrictive for all to authenticated
  using (care_private.can_manage_elder(elderly_profile_id)) with check (care_private.can_manage_elder(elderly_profile_id));
create policy "Revision membership guard" on public.care_arrangement_report_revisions as restrictive for select to authenticated
  using (exists(select 1 from public.care_arrangement_reports r where r.id=report_id and care_private.can_manage_elder(r.elderly_profile_id)));

alter table public.care_user_profiles enable row level security;
alter table public.care_families enable row level security;
alter table public.care_family_members enable row level security;
alter table public.elder_family_access enable row level security;
alter table public.elder_caregivers enable row level security;
alter table public.care_audit_events enable row level security;
revoke all on public.care_user_profiles,public.care_families,public.care_family_members,
  public.elder_family_access,public.elder_caregivers,public.care_audit_events from public,anon,authenticated;
grant select,insert,update on public.care_user_profiles to authenticated;
grant select on public.care_families,public.care_family_members,public.elder_family_access,public.elder_caregivers,public.care_audit_events to authenticated;
create policy "Own user profile" on public.care_user_profiles for all to authenticated using (id=auth.uid()) with check (id=auth.uid());
create policy "Active families" on public.care_families for select to authenticated using (care_private.family_role(id) is not null);
create policy "Own membership or family admin" on public.care_family_members for select to authenticated using (user_id=auth.uid() or care_private.is_admin(family_id));
create policy "Own elder grant or admin" on public.elder_family_access for select to authenticated using (user_id=auth.uid() or care_private.is_admin(family_id));
create policy "Own assignment or admin" on public.elder_caregivers for select to authenticated using (caregiver_user_id=auth.uid() or care_private.is_admin(family_id));
create policy "Admins read protected audit" on public.care_audit_events for select to authenticated using (care_private.is_admin(family_id));
create trigger audit_profile after insert or update or delete on public.elderly_profiles for each row execute function care_private.audit_change();
create trigger audit_daily after insert or update or delete on public.care_daily_records for each row execute function care_private.audit_change();
create trigger audit_member after insert or update or delete on public.care_family_members for each row execute function care_private.audit_change();
create trigger audit_elder_grant after insert or update or delete on public.elder_family_access for each row execute function care_private.audit_change();
create trigger audit_assignment after insert or update or delete on public.elder_caregivers for each row execute function care_private.audit_change();
create trigger audit_arrangement after insert or update or delete on public.care_arrangements for each row execute function care_private.audit_change();
create trigger audit_report after insert or update or delete on public.care_arrangement_reports for each row execute function care_private.audit_change();

revoke all on function public.create_care_family(text),public.invite_care_family_member(uuid,uuid,text),
  public.respond_care_invitation(uuid,boolean),public.revoke_care_family_member(uuid),
  public.set_care_elder_access(uuid,uuid,boolean),public.list_care_elders(uuid,uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.create_care_family(text),public.invite_care_family_member(uuid,uuid,text),
  public.respond_care_invitation(uuid,boolean),public.revoke_care_family_member(uuid),
  public.set_care_elder_access(uuid,uuid,boolean),public.list_care_elders(uuid,uuid,integer,integer) to authenticated;
commit;
