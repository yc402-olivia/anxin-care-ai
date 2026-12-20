-- Additive Care Schedule integration. Apply only in isolated staging after review.
begin;
alter table public.care_arrangements
 add column schedule_type text check(schedule_type in ('medication','appointment','rehabilitation','measurement','daily_care','family_activity','other')),
 add column end_time time(0),
 add column time_zone text not null default 'Asia/Taipei' check(time_zone='Asia/Taipei'),
 add column details jsonb not null default '{}' check(jsonb_typeof(details)='object' and octet_length(details::text)<=4000),
 add column reminder_settings jsonb not null default '{"enabled":false,"minutes_before":0}',
 add column assigned_members uuid[] not null default '{}',
 add column created_by uuid references auth.users(id),
 add column version integer not null default 1 check(version>0);
-- user_id retains its legacy profile-owner FK meaning; created_by is the actual actor.
alter table public.care_arrangements disable trigger audit_arrangement;
update public.care_arrangements set created_by=user_id;
alter table public.care_arrangements enable trigger audit_arrangement;
alter table public.care_arrangements alter column created_by set not null;
alter table public.care_arrangements alter column created_by set default auth.uid();

create function care_private.schedule_rule(a public.care_arrangements) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('title',a.title,'description',a.description,'category',a.category,
 'scheduled_time',to_char(a.scheduled_time,'HH24:MI'),'end_time',to_char(a.end_time,'HH24:MI'),
 'recurrence_type',a.recurrence_type,'recurrence_days',a.recurrence_days,'scheduled_date',a.scheduled_date,
 'effective_from',a.effective_from,'effective_until',a.effective_until,'requires_confirmation',a.requires_confirmation,
 'is_active',a.is_active,'time_zone',a.time_zone,'details',a.details,'reminder_settings',a.reminder_settings,'assigned_members',a.assigned_members,
 'schedule_type',coalesce(a.schedule_type,case a.category when 'medication' then 'medication' when 'appointment' then 'appointment' when 'health' then 'measurement' else 'daily_care' end))
$$;
create table public.care_schedule_versions (
 arrangement_id uuid not null references public.care_arrangements(id),
 version integer not null, effective_day date not null, rule jsonb not null,
 actor_user_id uuid not null references auth.users(id), created_at timestamptz not null default now(),
 primary key(arrangement_id,version)
);
insert into public.care_schedule_versions(arrangement_id,version,effective_day,rule,actor_user_id,created_at)
 select id,version,effective_from,care_private.schedule_rule(a),created_by,created_at from public.care_arrangements a;
create index care_schedule_version_day_idx on public.care_schedule_versions(arrangement_id,effective_day desc,version desc);
create function care_private.schedule_rule_on(aid uuid,day date) returns jsonb
language sql stable security definer set search_path='' as $$
 select rule from public.care_schedule_versions where arrangement_id=aid and effective_day<=day order by effective_day desc,version desc limit 1
$$;
create function care_private.schedule_occurs(rule jsonb,day date) returns boolean
language sql immutable set search_path='' as $$
 select coalesce((rule->>'is_active')::boolean and day>=(rule->>'effective_from')::date
 and (rule->>'effective_until' is null or day<=(rule->>'effective_until')::date)
 and (rule->>'recurrence_type'='daily' or rule->>'recurrence_type'='once' and day=(rule->>'scheduled_date')::date
 or rule->>'recurrence_type'='weekly' and (rule->'recurrence_days')@>to_jsonb(array[extract(dow from day)::integer])),false)
$$;
create function care_private.schedule_assignee_allowed(eid uuid,uid uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.elderly_profiles p join public.care_family_members m on m.family_id=p.family_id
 where p.id=eid and p.archived_at is null and m.user_id=uid and m.status='active'
 and (m.role='admin' or m.role='caregiver' and exists(select 1 from public.elder_caregivers c where c.elderly_profile_id=p.id and c.member_id=m.id and c.revoked_at is null)))
$$;
create or replace function public.validate_care_arrangement() returns trigger
language plpgsql security definer set search_path='' as $$
declare owner_id uuid; fld text; required_fields text[]; allowed_fields text[];
begin
 if not care_private.can_contribute(new.elderly_profile_id) then raise insufficient_privilege; end if;
 select user_id into owner_id from public.elderly_profiles where id=new.elderly_profile_id;
 if new.user_id<>owner_id then raise insufficient_privilege; end if;
 if tg_op='INSERT' then new.created_by:=auth.uid();new.created_at:=now();new.version:=1;
 else
  if new.id<>old.id or new.elderly_profile_id<>old.elderly_profile_id or new.user_id<>old.user_id or new.created_by<>old.created_by
    then raise insufficient_privilege; end if;
  if old.created_by<>auth.uid() and not care_private.can_manage_elder(old.elderly_profile_id) then raise insufficient_privilege; end if;
  new.created_at:=old.created_at;new.version:=old.version+1;
 end if;
 if coalesce(array_ndims(new.recurrence_days),1)<>1 or exists(select 1 from unnest(new.recurrence_days)d where d is null or d<0 or d>6)
 or cardinality(new.recurrence_days)<>(select count(distinct d)from unnest(new.recurrence_days)d) then raise check_violation; end if;
 if new.time_zone<>'Asia/Taipei' or cardinality(new.assigned_members)>20 or coalesce(array_ndims(new.assigned_members),1)<>1
 or cardinality(new.assigned_members)<>(select count(distinct u)from unnest(new.assigned_members)u)
 or exists(select 1 from unnest(new.assigned_members)u where u is null or not care_private.schedule_assignee_allowed(new.elderly_profile_id,u)) then raise check_violation; end if;
 if new.end_time is not null and (new.scheduled_time is null or new.end_time<=new.scheduled_time or new.end_time>=time '24:00' or extract(second from new.end_time)<>0) then raise check_violation; end if;
 if jsonb_typeof(new.reminder_settings)<>'object' or not (new.reminder_settings ?& array['enabled','minutes_before'])
 or exists(select 1 from jsonb_object_keys(new.reminder_settings)k where k not in ('enabled','minutes_before'))
 or jsonb_typeof(new.reminder_settings->'enabled')<>'boolean' or jsonb_typeof(new.reminder_settings->'minutes_before')<>'number' or new.reminder_settings->>'minutes_before' not in ('0','5','10','15','30','60')
 or ((new.reminder_settings->>'enabled')::boolean and new.scheduled_time is null) then raise check_violation; end if;
 if new.schedule_type is not null then
  if new.category<>(case new.schedule_type when 'medication' then 'medication' when 'appointment' then 'appointment' when 'rehabilitation' then 'activity' when 'measurement' then 'health' when 'family_activity' then 'activity' else 'general' end) then raise check_violation; end if;
  allowed_fields:=case new.schedule_type when 'medication' then array['medication_name','dosage','route'] when 'appointment' then array['hospital','department','doctor','location'] when 'measurement' then array['measurement'] when 'daily_care' then array[]::text[] else array['location'] end;
  required_fields:=case new.schedule_type when 'medication' then array['medication_name','dosage'] when 'appointment' then array['hospital','department'] when 'measurement' then array['measurement'] else array[]::text[] end;
  if exists(select 1 from jsonb_each(new.details)d where not d.key=any(allowed_fields) or jsonb_typeof(d.value)<>'string' or char_length(d.value#>>'{}')>300) then raise check_violation; end if;
  foreach fld in array required_fields loop if coalesce(btrim(new.details->>fld),'')='' then raise check_violation; end if;end loop;
  if new.schedule_type in ('medication','appointment','family_activity') and new.scheduled_time is null then raise check_violation; end if;
 end if;
 new.updated_at:=now();return new;
end;
$$;
drop trigger validate_care_arrangement on public.care_arrangements;
create trigger validate_care_arrangement before insert or update on public.care_arrangements for each row execute function public.validate_care_arrangement();
create function care_private.version_schedule() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.care_schedule_versions(arrangement_id,version,effective_day,rule,actor_user_id)
 values(new.id,new.version,case when tg_op='INSERT' then new.effective_from else (now() at time zone 'Asia/Taipei')::date+1 end,care_private.schedule_rule(new),auth.uid());
 return new;
end;
$$;
create trigger version_care_schedule after insert or update on public.care_arrangements for each row execute function care_private.version_schedule();
-- Existing audit_arrangement/audit_report triggers remain the sole audit writers.

drop policy "Owners read arrangements" on public.care_arrangements;
drop policy "Owners create arrangements" on public.care_arrangements;
drop policy "Arrangement membership guard" on public.care_arrangements;
create policy "Arrangement membership guard" on public.care_arrangements as restrictive for all to authenticated using(care_private.can_access_elder(elderly_profile_id)) with check(care_private.can_contribute(elderly_profile_id));
create policy schedule_read on public.care_arrangements for select to authenticated using(care_private.can_access_elder(elderly_profile_id));
create policy schedule_create on public.care_arrangements for insert to authenticated with check(care_private.can_contribute(elderly_profile_id) and created_by=auth.uid());
alter table public.care_schedule_versions enable row level security;
revoke all on public.care_schedule_versions from anon,authenticated;
grant select on public.care_schedule_versions to authenticated;
create policy schedule_version_read on public.care_schedule_versions for select to authenticated using(exists(select 1 from public.care_arrangements a where a.id=arrangement_id and care_private.can_access_elder(a.elderly_profile_id)));

create function public.list_care_schedules(p_elder_id uuid,p_limit integer default 100,p_offset integer default 0) returns setof jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not care_private.can_access_elder(p_elder_id) then raise insufficient_privilege;end if;
 return query select to_jsonb(a)||jsonb_build_object('family_id',p.family_id,'versions',coalesce((select jsonb_agg(jsonb_build_object('version',v.version,'effective_day',v.effective_day,'rule',v.rule)order by v.version)from public.care_schedule_versions v where v.arrangement_id=a.id),'[]'::jsonb))
 from public.care_arrangements a join public.elderly_profiles p on p.id=a.elderly_profile_id where a.elderly_profile_id=p_elder_id order by a.created_at,a.id limit greatest(1,least(p_limit,100)) offset greatest(0,least(p_offset,10000));
end;
$$;
create function public.list_care_schedule_assignees(p_elder_id uuid) returns table(user_id uuid,name text)
language plpgsql security definer set search_path='' as $$
begin
 if not care_private.can_contribute(p_elder_id) then raise insufficient_privilege;end if;
 return query select m.user_id,coalesce(nullif(u.name,''),'未填寫姓名') from public.care_family_members m
 join public.elderly_profiles p on p.family_id=m.family_id left join public.care_user_profiles u on u.id=m.user_id
 where p.id=p_elder_id and care_private.schedule_assignee_allowed(p_elder_id,m.user_id) order by m.created_at,m.id limit 100;
end;
$$;
create function public.save_care_schedule(p_elder_id uuid,p_id uuid,p_rule jsonb,p_expected_version integer default null,p_active boolean default true) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.care_arrangements; owner_id uuid; target public.care_arrangements;
begin
 if not care_private.can_contribute(p_elder_id) then raise insufficient_privilege;end if;
 if p_active is null or jsonb_typeof(p_rule)<>'object' or exists(select 1 from jsonb_object_keys(p_rule)k where k not in ('title','description','category','scheduled_time','recurrence_type','recurrence_days','scheduled_date','effective_from','effective_until','requires_confirmation','schedule_type','end_time','time_zone','details','reminder_settings','assigned_members')) then raise check_violation;end if;
 select * into target from jsonb_populate_record(null::public.care_arrangements,p_rule);
 if target.schedule_type is null or target.time_zone is null or target.details is null or target.assigned_members is null or target.reminder_settings is null then raise check_violation;end if;
 select * into a from public.care_arrangements where id=p_id for update;
 if found then
  if a.elderly_profile_id<>p_elder_id or a.created_by<>auth.uid() and not care_private.can_manage_elder(p_elder_id) then raise insufficient_privilege;end if;
  if p_expected_version is null then
   if a.created_by=auth.uid() and (care_private.schedule_rule(a)-'is_active')=p_rule and a.is_active=p_active then return to_jsonb(a);end if;
   raise serialization_failure;
  end if;
  if p_expected_version<>a.version then raise serialization_failure;end if;
  update public.care_arrangements set title=target.title,description=target.description,category=target.category,scheduled_time=target.scheduled_time,
   recurrence_type=target.recurrence_type,recurrence_days=target.recurrence_days,scheduled_date=target.scheduled_date,effective_from=target.effective_from,effective_until=target.effective_until,
   requires_confirmation=target.requires_confirmation,schedule_type=target.schedule_type,end_time=target.end_time,time_zone=target.time_zone,details=target.details,reminder_settings=target.reminder_settings,assigned_members=target.assigned_members,is_active=p_active where id=p_id returning * into a;
 else
  if p_expected_version is not null then raise serialization_failure;end if;
  select user_id into owner_id from public.elderly_profiles where id=p_elder_id;
  insert into public.care_arrangements(id,elderly_profile_id,user_id,title,description,category,scheduled_time,recurrence_type,recurrence_days,scheduled_date,effective_from,effective_until,requires_confirmation,schedule_type,end_time,time_zone,details,reminder_settings,assigned_members,is_active)
  values(p_id,p_elder_id,owner_id,target.title,target.description,target.category,target.scheduled_time,target.recurrence_type,target.recurrence_days,target.scheduled_date,target.effective_from,target.effective_until,target.requires_confirmation,target.schedule_type,target.end_time,target.time_zone,target.details,target.reminder_settings,target.assigned_members,p_active)
  on conflict(id)do nothing returning * into a;
  if not found then
   select * into a from public.care_arrangements where id=p_id;
   if a.elderly_profile_id<>p_elder_id or a.created_by<>auth.uid() or (care_private.schedule_rule(a)-'is_active')<>p_rule or a.is_active<>p_active then raise serialization_failure;end if;
  end if;
 end if;
 return to_jsonb(a);
end;
$$;

-- Reports remain a separate occurrence record. Snapshot and original reporter never change on correction.
create or replace function public.validate_care_arrangement_report() returns trigger language plpgsql security definer set search_path='' as $$
declare a public.care_arrangements;rule jsonb;
begin
 if not care_private.can_contribute(new.elderly_profile_id) then raise insufficient_privilege;end if;
 select * into a from public.care_arrangements where id=new.arrangement_id and elderly_profile_id=new.elderly_profile_id;
 if not found then raise insufficient_privilege;end if;
 if tg_op='UPDATE' then
  if new.id<>old.id or new.arrangement_id<>old.arrangement_id or new.elderly_profile_id<>old.elderly_profile_id or new.user_id<>old.user_id or new.scheduled_date<>old.scheduled_date then raise insufficient_privilege;end if;
  if old.reported_by<>auth.uid() and not care_private.can_manage_elder(new.elderly_profile_id) then raise insufficient_privilege;end if;
 end if;
 rule:=care_private.schedule_rule_on(a.id,new.scheduled_date);
 if new.scheduled_date<>(now() at time zone 'Asia/Taipei')::date or not care_private.schedule_occurs(rule,new.scheduled_date) or not coalesce((rule->>'requires_confirmation')::boolean,false) then raise check_violation;end if;
 if tg_op='INSERT' then
  new.user_id:=a.user_id;new.reported_by:=auth.uid();new.reported_at:=now();new.created_at:=now();new.version:=1;new.arrangement_snapshot:=rule||jsonb_build_object('id',a.id,'elderly_profile_id',a.elderly_profile_id);
 else
  new.reported_by:=old.reported_by;new.reported_at:=old.reported_at;new.created_at:=old.created_at;new.version:=old.version+1;new.arrangement_snapshot:=old.arrangement_snapshot;
 end if;
 new.actual_time:=null;new.updated_at:=now();return new;
end;
$$;
drop policy "Owners read arrangement reports" on public.care_arrangement_reports;
drop policy "Owners create arrangement reports" on public.care_arrangement_reports;
drop policy "Owners correct arrangement reports" on public.care_arrangement_reports;
drop policy "Owners read report revisions" on public.care_arrangement_report_revisions;
drop policy "Report membership guard" on public.care_arrangement_reports;
create policy "Report membership guard" on public.care_arrangement_reports as restrictive for all to authenticated using(care_private.can_access_elder(elderly_profile_id)) with check(care_private.can_contribute(elderly_profile_id));
drop policy "Revision membership guard" on public.care_arrangement_report_revisions;
create policy "Revision membership guard" on public.care_arrangement_report_revisions as restrictive for select to authenticated using(exists(select 1 from public.care_arrangement_reports r where r.id=report_id and care_private.can_access_elder(r.elderly_profile_id)));
create policy schedule_reports_read on public.care_arrangement_reports for select to authenticated using(care_private.can_access_elder(elderly_profile_id));
create policy schedule_reports_create on public.care_arrangement_reports for insert to authenticated with check(care_private.can_contribute(elderly_profile_id) and reported_by=auth.uid());
create policy schedule_reports_correct on public.care_arrangement_reports for update to authenticated using(care_private.can_contribute(elderly_profile_id) and (reported_by=auth.uid() or care_private.can_manage_elder(elderly_profile_id))) with check(care_private.can_contribute(elderly_profile_id));
create policy schedule_report_history_read on public.care_arrangement_report_revisions for select to authenticated using(exists(select 1 from public.care_arrangement_reports r where r.id=report_id and care_private.can_access_elder(r.elderly_profile_id)));
create function public.list_care_schedule_reports(p_elder_id uuid,p_from date,p_until date,p_limit integer default 100,p_offset integer default 0) returns setof public.care_arrangement_reports
language plpgsql security definer set search_path='' as $$
begin
 if not care_private.can_access_elder(p_elder_id) then raise insufficient_privilege;end if;
 if p_from is null or p_until is null or p_until<p_from or p_until-p_from>41 then raise check_violation;end if;
 return query select * from public.care_arrangement_reports where elderly_profile_id=p_elder_id and scheduled_date between p_from and p_until order by scheduled_date,arrangement_id limit greatest(1,least(p_limit,100)) offset greatest(0,least(p_offset,10000));
end;
$$;
create function public.save_care_schedule_report(p_elder_id uuid,p_arrangement_id uuid,p_day date,p_id uuid,p_status text,p_notes text,p_expected_version integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.care_arrangement_reports;
begin
 if not care_private.can_contribute(p_elder_id) then raise insufficient_privilege;end if;
 perform 1 from public.care_arrangements where id=p_arrangement_id and elderly_profile_id=p_elder_id for update;
 if not found then raise insufficient_privilege;end if;
 select * into r from public.care_arrangement_reports where arrangement_id=p_arrangement_id and scheduled_date=p_day for update;
 if found then
  if p_expected_version is null then
   if r.id=p_id and r.status=p_status and r.notes=p_notes and r.reported_by=auth.uid() then return to_jsonb(r);end if;
   raise serialization_failure;
  end if;
  if r.id<>p_id or r.version<>p_expected_version then raise serialization_failure;end if;
  update public.care_arrangement_reports set status=p_status,notes=p_notes where id=r.id returning * into r;
 else
  if p_expected_version is not null then raise serialization_failure;end if;
  insert into public.care_arrangement_reports(id,arrangement_id,elderly_profile_id,scheduled_date,status,notes) values(p_id,p_arrangement_id,p_elder_id,p_day,p_status,p_notes) returning * into r;
 end if;
 return to_jsonb(r);
end;
$$;
-- Keep the previous read-only endpoint compatible, now projecting the same dated version.
create or replace function public.list_authorized_care_reminders(p_elder_id uuid,p_limit integer default 20,p_offset integer default 0)
returns table(id uuid,title text,description text,category text,scheduled_time time,requires_confirmation boolean)
language plpgsql security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Taipei')::date;
begin
 if not care_private.can_access_elder(p_elder_id) or not exists(select 1 from public.elderly_profiles where elderly_profiles.id=p_elder_id and archived_at is null)then raise insufficient_privilege;end if;
 return query select a.id,r.rule->>'title',r.rule->>'description',r.rule->>'category',(r.rule->>'scheduled_time')::time,(r.rule->>'requires_confirmation')::boolean
 from public.care_arrangements a cross join lateral(select care_private.schedule_rule_on(a.id,today)rule)r
 where a.elderly_profile_id=p_elder_id and care_private.schedule_occurs(r.rule,today)
 order by (r.rule->>'scheduled_time')::time nulls last,a.id limit greatest(1,least(coalesce(p_limit,20),100))offset greatest(0,least(coalesce(p_offset,0),10000));
end;
$$;
revoke all on function care_private.schedule_rule(public.care_arrangements),care_private.schedule_rule_on(uuid,date),care_private.schedule_occurs(jsonb,date),care_private.schedule_assignee_allowed(uuid,uuid),care_private.version_schedule() from public,anon,authenticated;
revoke all on function public.validate_care_arrangement(),public.validate_care_arrangement_report() from public,anon,authenticated;
revoke all on function public.list_care_schedules(uuid,integer,integer),public.list_care_schedule_assignees(uuid),public.save_care_schedule(uuid,uuid,jsonb,integer,boolean),public.list_care_schedule_reports(uuid,date,date,integer,integer),public.save_care_schedule_report(uuid,uuid,date,uuid,text,text,integer) from public,anon;
grant execute on function public.list_care_schedules(uuid,integer,integer),public.list_care_schedule_assignees(uuid),public.save_care_schedule(uuid,uuid,jsonb,integer,boolean),public.list_care_schedule_reports(uuid,date,date,integer,integer),public.save_care_schedule_report(uuid,uuid,date,uuid,text,text,integer) to authenticated;
commit;
