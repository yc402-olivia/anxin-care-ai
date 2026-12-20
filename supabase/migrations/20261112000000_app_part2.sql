-- App Part 2. Additive; staging/local migration only until separately approved.
begin;
alter table public.care_daily_records drop constraint care_daily_records_category_check;
alter table public.care_daily_records add constraint care_daily_records_category_check check
 (category in ('general','meals','water','medication','sleep','discomfort','activity','incident','meal','toilet','vital_sign','other','emotion'));

create function care_private.valid_app_measurement(kind text, value jsonb) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(case
 when kind='blood_pressure' and jsonb_typeof(value->'systolic')='number' and jsonb_typeof(value->'diastolic')='number' then
   (value->>'systolic')::numeric between 40 and 300 and (value->>'diastolic')::numeric between 20 and 200
   and (value->>'systolic')::numeric > (value->>'diastolic')::numeric
   and trunc((value->>'systolic')::numeric)=(value->>'systolic')::numeric and trunc((value->>'diastolic')::numeric)=(value->>'diastolic')::numeric
 when kind in ('pulse','weight','oxygen_saturation') and jsonb_typeof(value->'value')='number' then
   case kind when 'pulse' then (value->>'value')::numeric between 20 and 250 and trunc((value->>'value')::numeric)=(value->>'value')::numeric
   when 'weight' then (value->>'value')::numeric between 1 and 500
   else (value->>'value')::numeric between 50 and 100 end
 when kind in ('temperature','blood_glucose') then true
 else false end,false)
$$;
revoke all on function care_private.valid_app_measurement(text,jsonb) from public,anon;
grant execute on function care_private.valid_app_measurement(text,jsonb) to authenticated;
-- Enforce new writes without rejecting or deleting historical measurements outside the new UI limits.
alter table public.care_health_measurements add constraint app_measurement_format check(care_private.valid_app_measurement(measurement_type,value)) not valid;
create index care_health_chart_idx on public.care_health_measurements(elderly_profile_id,measurement_type,measured_at desc,id) where archived_at is null;

create function public.care_space_context(p_elder_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare fid uuid; r text;
begin
 if auth.uid() is null or not care_private.can_access_elder(p_elder_id) then raise insufficient_privilege using message='Not permitted'; end if;
 select family_id into fid from public.elderly_profiles where id=p_elder_id;
 if fid is null then raise insufficient_privilege using message='Not permitted'; end if;
 r:=care_private.family_role(fid);
 return jsonb_build_object('family_id',fid,'elderly_profile_id',p_elder_id,'user_id',auth.uid(),'role',r,
   'can_manage',care_private.can_manage_elder(p_elder_id),'can_contribute',care_private.can_contribute(p_elder_id));
end;
$$;
create function public.list_care_space_members(p_elder_id uuid) returns table
 (id uuid,family_id uuid,user_id uuid,role text,status text,name text,assigned boolean)
language plpgsql security definer set search_path='' as $$
declare fid uuid;
begin
 if not care_private.can_manage_elder(p_elder_id) then raise insufficient_privilege using message='Not permitted'; end if;
 select p.family_id into fid from public.elderly_profiles p where p.id=p_elder_id;
 return query select m.id,m.family_id,m.user_id,m.role,m.status,coalesce(nullif(u.name,''),'未填寫姓名'),
   (m.role='admin' or exists(select 1 from public.elder_caregivers c where c.member_id=m.id and c.elderly_profile_id=p_elder_id and c.revoked_at is null)
    or exists(select 1 from public.elder_family_access a where a.member_id=m.id and a.elderly_profile_id=p_elder_id and a.revoked_at is null))
 from public.care_family_members m left join public.care_user_profiles u on u.id=m.user_id
 where m.family_id=fid order by m.created_at,m.id limit 100;
end;
$$;
create function public.invite_care_space_member(p_elder_id uuid,p_user_id uuid,p_role text) returns void
language plpgsql security definer set search_path='' as $$
declare fid uuid;
begin
 if not care_private.can_manage_elder(p_elder_id) then raise insufficient_privilege using message='Not permitted'; end if;
 if p_role not in ('admin','caregiver') or p_role is null then raise check_violation using message='Invalid role'; end if;
 select family_id into fid from public.elderly_profiles where id=p_elder_id;
 perform public.invite_care_family_member(fid,p_user_id,p_role);
end;
$$;
create function public.update_care_space_member(p_elder_id uuid,p_member_id uuid,p_action text,p_role text default null,p_allowed boolean default null) returns void
language plpgsql security definer set search_path='' as $$
declare fid uuid; m public.care_family_members;
begin
 select family_id into fid from public.elderly_profiles where id=p_elder_id;
 perform 1 from public.care_families where id=fid for update;
 if not care_private.can_manage_elder(p_elder_id) then raise insufficient_privilege using message='Not permitted'; end if;
 select * into m from public.care_family_members where id=p_member_id and family_id=fid;
 if not found then raise insufficient_privilege using message='Not permitted'; end if;
 if p_action='revoke' then perform public.revoke_care_family_member(m.id);
 elsif p_action='grant' then
   perform public.set_care_elder_access(p_elder_id,m.id,p_allowed);
 elsif p_action='role' then
   if p_role is null or p_role not in ('admin','caregiver') or m.status<>'active' then raise check_violation using message='Invalid role'; end if;
   if m.role='admin' and p_role<>'admin' and (select count(*) from public.care_family_members where family_id=fid and role='admin' and status='active')<=1
     then raise check_violation using message='Last administrator must remain'; end if;
   update public.care_family_members set role=p_role,updated_at=now() where id=m.id;
   -- Never resurrect an old assignment implicitly when a role changes.
   if p_role<>m.role then
     update public.elder_caregivers set revoked_at=now() where member_id=m.id and revoked_at is null;
     update public.elder_family_access set revoked_at=now() where member_id=m.id and revoked_at is null;
   end if;
 else raise check_violation using message='Invalid action'; end if;
end;
$$;
create function public.list_care_record_history(p_record_id uuid) returns table
 (id uuid,action text,occurred_at timestamptz,actor_user_id uuid,before_data jsonb,after_data jsonb)
language plpgsql security definer set search_path='' as $$
declare r public.care_daily_records;
begin
 select * into r from public.care_daily_records where care_daily_records.id=p_record_id;
 if r.id is null or not care_private.can_access_elder(r.elderly_profile_id) or
    not (care_private.can_manage_elder(r.elderly_profile_id) or r.created_by=auth.uid()) then raise insufficient_privilege using message='Not permitted'; end if;
 return query select a.id,a.action,a.occurred_at,a.actor_user_id,
   case when a.before_data is null then null else jsonb_build_object('notes',a.before_data->'notes','category',a.before_data->'category','event_time',a.before_data->'event_time','record_date',a.before_data->'record_date','version',a.before_data->'version') end,
   case when a.after_data is null then null else jsonb_build_object('notes',a.after_data->'notes','category',a.after_data->'category','event_time',a.after_data->'event_time','record_date',a.after_data->'record_date','version',a.after_data->'version') end
 from public.care_audit_events a where a.resource_type='care_daily_records' and a.resource_id=r.id order by a.occurred_at desc,a.id desc limit 50;
end;
$$;
create function public.list_authorized_care_reminders(p_elder_id uuid,p_limit integer default 20,p_offset integer default 0)
returns table(id uuid,title text,description text,category text,scheduled_time time,requires_confirmation boolean)
language plpgsql security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Taipei')::date;
begin
 if not care_private.can_access_elder(p_elder_id) or not exists(select 1 from public.elderly_profiles where elderly_profiles.id=p_elder_id and archived_at is null)
   then raise insufficient_privilege using message='Not permitted'; end if;
 return query select a.id,a.title,a.description,a.category,a.scheduled_time,a.requires_confirmation from public.care_arrangements a
 where a.elderly_profile_id=p_elder_id and a.is_active and a.effective_from<=today and (a.effective_until is null or a.effective_until>=today)
 and (a.recurrence_type='daily' or a.recurrence_type='once' and a.scheduled_date=today or a.recurrence_type='weekly' and extract(dow from today)::smallint=any(a.recurrence_days))
 order by a.scheduled_time nulls last,a.id limit greatest(1,least(coalesce(p_limit,20),100)) offset greatest(0,least(coalesce(p_offset,0),10000));
end;
$$;
revoke all on function public.list_authorized_care_reminders(uuid,integer,integer) from public,anon;
grant execute on function public.list_authorized_care_reminders(uuid,integer,integer) to authenticated;
revoke all on function public.care_space_context(uuid),public.list_care_space_members(uuid),public.invite_care_space_member(uuid,uuid,text),
 public.update_care_space_member(uuid,uuid,text,text,boolean),public.list_care_record_history(uuid) from public,anon;
grant execute on function public.care_space_context(uuid),public.list_care_space_members(uuid),public.invite_care_space_member(uuid,uuid,text),
 public.update_care_space_member(uuid,uuid,text,text,boolean),public.list_care_record_history(uuid) to authenticated;
commit;
