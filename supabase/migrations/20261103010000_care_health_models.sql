-- Phase 1 models only. No background AI jobs, medication automation or notifications are faked.
begin;
create table public.care_medications (
  id uuid primary key default gen_random_uuid(),
  elderly_profile_id uuid not null references public.elderly_profiles(id),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  dosage text not null default '' check (char_length(dosage)<=300),
  instructions text not null default '' check (char_length(instructions)<=2000),
  created_by uuid not null default auth.uid() references auth.users(id),
  archived_at timestamptz,
  created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
  unique(id,elderly_profile_id)
);
-- Guard array operators with CASE so malformed objects fail validation, not evaluation errors.
create function care_private.valid_recurrence(rule jsonb) returns boolean
language sql immutable set search_path='' as $$
  select case when jsonb_typeof(rule)<>'object' then false
    when rule='{"frequency":"daily"}'::jsonb then true
    when rule->>'frequency'='weekly' and jsonb_typeof(rule->'days')='array' then
      rule - 'frequency' - 'days'='{}'::jsonb and jsonb_array_length(rule->'days') between 1 and 7
      and not exists(select 1 from jsonb_array_elements(rule->'days') d where d not in ('0'::jsonb,'1'::jsonb,'2'::jsonb,'3'::jsonb,'4'::jsonb,'5'::jsonb,'6'::jsonb))
      and jsonb_array_length(rule->'days')=(select count(distinct d) from jsonb_array_elements(rule->'days') d)
    else false end
$$;
create table public.care_medication_schedules (
  id uuid primary key default gen_random_uuid(),
  medication_id uuid not null,elderly_profile_id uuid not null,
  scheduled_time time(0) not null check (scheduled_time<time '24:00' and extract(second from scheduled_time)=0),
  recurrence_rule jsonb not null check (care_private.valid_recurrence(recurrence_rule)),
  start_date date not null check (start_date>=date '1800-01-01'),
  end_date date check (end_date>=start_date),
  created_by uuid not null default auth.uid() references auth.users(id),archived_at timestamptz,
  created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
  foreign key(medication_id,elderly_profile_id) references public.care_medications(id,elderly_profile_id)
);
create function care_private.valid_measurement(kind text,value jsonb,unit text) returns boolean
language sql immutable set search_path='' as $$
  select coalesce(case when jsonb_typeof(value)<>'object' then false
    when kind='blood_pressure' then unit='mmHg' and value - 'systolic' - 'diastolic'='{}'::jsonb
      and jsonb_typeof(value->'systolic')='number' and jsonb_typeof(value->'diastolic')='number'
    when kind='temperature' then unit='°C' and value - 'value'='{}'::jsonb and jsonb_typeof(value->'value')='number'
    when kind='weight' then unit='kg' and value - 'value'='{}'::jsonb and jsonb_typeof(value->'value')='number'
    when kind='blood_glucose' then unit in ('mg/dL','mmol/L') and value - 'value'='{}'::jsonb and jsonb_typeof(value->'value')='number'
    when kind='pulse' then unit='bpm' and value - 'value'='{}'::jsonb and jsonb_typeof(value->'value')='number'
    when kind='oxygen_saturation' then unit='%' and value - 'value'='{}'::jsonb and jsonb_typeof(value->'value')='number'
    else false end,false)
$$;
create table public.care_health_measurements (
  id uuid primary key default gen_random_uuid(),elderly_profile_id uuid not null references public.elderly_profiles(id),
  measurement_type text not null, value jsonb not null,unit text not null,
  measured_at timestamptz not null check (measured_at<=now()+interval '5 minutes'),
  created_by uuid not null default auth.uid() references auth.users(id),archived_at timestamptz,
  created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
  check(octet_length(value::text)<=1000 and care_private.valid_measurement(measurement_type,value,unit))
);
create table public.care_daily_summaries (
  id uuid primary key default gen_random_uuid(),elderly_profile_id uuid not null references public.elderly_profiles(id),
  summary_date date not null check (summary_date<=(now() at time zone 'Asia/Taipei')::date),
  summary_content text not null default '' check (char_length(summary_content)<=12000),
  generated_at timestamptz,model_version text check (char_length(model_version)<=120),
  status text not null default 'pending' check (status in ('pending','ready','failed')),
  created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
  unique(elderly_profile_id,summary_date),
  check(status<>'ready' or (btrim(summary_content)<>'' and generated_at is not null and nullif(btrim(model_version),'') is not null))
);
create table public.care_notifications (
  id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id),
  elderly_profile_id uuid references public.elderly_profiles(id),
  notification_type text not null check(notification_type in ('reminder','care_update','summary_ready','family_invitation')),
  title text not null check(char_length(btrim(title)) between 1 and 120),
  content text not null default '' check(char_length(content)<=2000),
  read_at timestamptz,created_at timestamptz not null default now()
);
create index care_medications_elder_idx on public.care_medications(elderly_profile_id,archived_at,id);
create index care_medication_schedule_idx on public.care_medication_schedules(elderly_profile_id,medication_id,archived_at);
create index care_measurement_elder_idx on public.care_health_measurements(elderly_profile_id,measured_at desc,id);
create index care_notification_user_idx on public.care_notifications(user_id,created_at desc,id);

create function care_private.prepare_health_resource() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op='INSERT' then new.created_by:=auth.uid(); new.created_at:=now();
  elsif new.id<>old.id or new.elderly_profile_id<>old.elderly_profile_id or new.created_by<>old.created_by
    or (tg_table_name='care_medication_schedules' and to_jsonb(new)->>'medication_id' is distinct from to_jsonb(old)->>'medication_id')
    then raise check_violation using message='Resource identity is immutable';
  else new.created_at:=old.created_at; end if;
  new.updated_at:=now(); return new;
end;
$$;
revoke all on function care_private.prepare_health_resource() from public,anon,authenticated;
revoke all on function care_private.valid_recurrence(jsonb),care_private.valid_measurement(text,jsonb,text) from public,anon,authenticated;
grant execute on function care_private.valid_recurrence(jsonb),care_private.valid_measurement(text,jsonb,text) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['care_medications','care_medication_schedules','care_health_measurements'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select,insert,update on public.%I to authenticated',t);
    execute format('create policy authorized_read on public.%I for select to authenticated using (care_private.can_access_elder(elderly_profile_id))',t);
    if t='care_health_measurements' then
      execute format('create policy authorized_insert on public.%I for insert to authenticated with check (care_private.can_contribute(elderly_profile_id) and created_by=auth.uid())',t);
      execute format('create policy authorized_update on public.%I for update to authenticated using (care_private.can_contribute(elderly_profile_id) and (created_by=auth.uid() or care_private.can_manage_elder(elderly_profile_id))) with check (care_private.can_contribute(elderly_profile_id) and (created_by=auth.uid() or care_private.can_manage_elder(elderly_profile_id)))',t);
    else
      execute format('create policy authorized_insert on public.%I for insert to authenticated with check (care_private.can_manage_elder(elderly_profile_id) and care_private.can_contribute(elderly_profile_id) and created_by=auth.uid())',t);
      execute format('create policy authorized_update on public.%I for update to authenticated using (care_private.can_manage_elder(elderly_profile_id) and care_private.can_contribute(elderly_profile_id)) with check (care_private.can_manage_elder(elderly_profile_id) and care_private.can_contribute(elderly_profile_id))',t);
    end if;
    execute format('create trigger prepare_health before insert or update on public.%I for each row execute function care_private.prepare_health_resource()',t);
    execute format('create trigger audit_health after insert or update or delete on public.%I for each row execute function care_private.audit_change()',t);
  end loop;
end;
$$;
alter table public.care_daily_summaries enable row level security;
alter table public.care_notifications enable row level security;
revoke all on public.care_daily_summaries,public.care_notifications from public,anon,authenticated;
grant select on public.care_daily_summaries,public.care_notifications to authenticated;
grant update(read_at) on public.care_notifications to authenticated;
-- AI family summaries are not implicitly part of a caregiver's necessary care-information scope.
create policy authorized_summary_read on public.care_daily_summaries for select to authenticated using(care_private.can_read_full_profile(elderly_profile_id));
create policy own_notifications on public.care_notifications for select to authenticated using(user_id=auth.uid() and (elderly_profile_id is null or care_private.can_access_elder(elderly_profile_id)) and (notification_type<>'summary_ready' or care_private.can_read_full_profile(elderly_profile_id)));
create policy own_read_receipts on public.care_notifications for update to authenticated
  using(user_id=auth.uid() and (elderly_profile_id is null or care_private.can_access_elder(elderly_profile_id)) and (notification_type<>'summary_ready' or care_private.can_read_full_profile(elderly_profile_id)))
  with check(user_id=auth.uid() and (elderly_profile_id is null or care_private.can_access_elder(elderly_profile_id)) and (notification_type<>'summary_ready' or care_private.can_read_full_profile(elderly_profile_id)));
create trigger audit_summary after insert or update or delete on public.care_daily_summaries for each row execute function care_private.audit_change();
-- Summaries/notifications are read-only until a real authenticated, scoped producer is implemented.
-- No service-role key, scheduled job, external notification delivery or fake AI output is added here.
commit;
