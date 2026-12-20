-- Local V3 batch 1. Additive, owner-only. No visit, document or existing profile rewrites.
begin;
create table public.care_arrangements (
  id uuid primary key default gen_random_uuid(),
  elderly_profile_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id),
  title text not null check (char_length(btrim(title, E' \n\r\t')) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  category text not null default 'general' check (category in ('general','meals','medication','health','activity','hygiene','appointment')),
  scheduled_time time(0) check (extract(second from scheduled_time) = 0 and scheduled_time < time '24:00'),
  recurrence_type text not null check (recurrence_type in ('daily','weekly','once')),
  recurrence_days smallint[] not null default '{}',
  scheduled_date date,
  requires_confirmation boolean not null default false,
  is_active boolean not null default true,
  effective_from date not null check (effective_from between date '1800-01-01' and date '9999-12-31'),
  effective_until date check (effective_until >= effective_from and effective_until <= date '9999-12-31'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, elderly_profile_id, user_id),
  foreign key (elderly_profile_id, user_id) references public.elderly_profiles(id, user_id),
  check ((recurrence_type = 'weekly' and cardinality(recurrence_days) between 1 and 7)
    or (recurrence_type <> 'weekly' and cardinality(recurrence_days) = 0)),
  check ((recurrence_type = 'once' and scheduled_date is not null and effective_until is not null and effective_from = scheduled_date and effective_until = scheduled_date)
    or (recurrence_type <> 'once' and scheduled_date is null))
);
create index care_arrangements_owner_schedule_idx on public.care_arrangements(user_id, elderly_profile_id, scheduled_time, title, id);
create function public.validate_care_arrangement() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.user_id is distinct from auth.uid() then raise exception 'Arrangement owner mismatch'; end if;
  if coalesce(array_ndims(new.recurrence_days),1) <> 1
    or exists (select 1 from unnest(new.recurrence_days) d where d is null or d < 0 or d > 6)
    or cardinality(new.recurrence_days) <> (select count(distinct d) from unnest(new.recurrence_days) d) then
    raise exception 'Invalid recurrence weekdays';
  end if;
  new.created_at := now(); new.updated_at := now();
  return new;
end;
$$;
create trigger validate_care_arrangement before insert on public.care_arrangements
  for each row execute function public.validate_care_arrangement();

create table public.care_arrangement_reports (
  id uuid primary key default gen_random_uuid(),
  arrangement_id uuid not null,
  elderly_profile_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id),
  scheduled_date date not null,
  status text not null check (status in ('completed','not_done','pending_later')),
  notes text not null default '' check (char_length(notes) <= 2000),
  reported_by uuid not null default auth.uid() references auth.users(id),
  reported_at timestamptz not null default now(),
  actual_time time(0), -- Remains null unless an explicit event time is supported in a later batch.
  arrangement_snapshot jsonb not null default '{}',
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (arrangement_id, scheduled_date),
  foreign key (arrangement_id, elderly_profile_id, user_id) references public.care_arrangements(id, elderly_profile_id, user_id)
);
create index care_arrangement_reports_owner_day_idx on public.care_arrangement_reports(user_id, elderly_profile_id, scheduled_date, arrangement_id);
create table public.care_arrangement_report_revisions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.care_arrangement_reports(id),
  user_id uuid not null references auth.users(id),
  actor_user_id uuid not null references auth.users(id),
  previous_status text,
  previous_notes text,
  new_status text not null,
  new_notes text not null,
  version integer not null,
  created_at timestamptz not null default now(),
  unique (report_id, version)
);
create index care_report_revisions_owner_idx on public.care_arrangement_report_revisions(user_id, report_id, version);

create function public.validate_care_arrangement_report() returns trigger
language plpgsql set search_path = '' as $$
declare a public.care_arrangements; taipei_today date := (now() at time zone 'Asia/Taipei')::date;
begin
  if new.user_id is distinct from auth.uid() then raise exception 'Report owner mismatch'; end if;
  if tg_op = 'UPDATE' then
    if new.id <> old.id or new.arrangement_id <> old.arrangement_id or new.elderly_profile_id <> old.elderly_profile_id
      or new.user_id <> old.user_id or new.scheduled_date <> old.scheduled_date then raise exception 'Report identity is immutable'; end if;
  end if;
  select * into a from public.care_arrangements where id = new.arrangement_id and user_id = auth.uid() and elderly_profile_id = new.elderly_profile_id;
  if not found or not a.is_active or not a.requires_confirmation or new.scheduled_date <> taipei_today
    or new.scheduled_date < a.effective_from or (a.effective_until is not null and new.scheduled_date > a.effective_until)
    or (a.recurrence_type = 'once' and new.scheduled_date <> a.scheduled_date)
    or (a.recurrence_type = 'weekly' and not (extract(dow from new.scheduled_date)::smallint = any(a.recurrence_days))) then
    raise exception 'Arrangement is not reportable on this day';
  end if;
  if tg_op = 'INSERT' then
    new.reported_by := auth.uid(); new.reported_at := now(); new.created_at := now(); new.version := 1;
    new.arrangement_snapshot := to_jsonb(a);
  else
    new.reported_by := old.reported_by; new.reported_at := old.reported_at; new.created_at := old.created_at;
    new.arrangement_snapshot := old.arrangement_snapshot; new.version := old.version + 1;
  end if;
  new.actual_time := null; -- A click timestamp is never silently treated as the actual activity time.
  new.updated_at := now();
  return new;
end;
$$;
create trigger validate_care_arrangement_report before insert or update on public.care_arrangement_reports
  for each row execute function public.validate_care_arrangement_report();
create function public.audit_care_arrangement_report() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.care_arrangement_report_revisions(report_id,user_id,actor_user_id,previous_status,previous_notes,new_status,new_notes,version)
  values (new.id,new.user_id,auth.uid(),case when tg_op='UPDATE' then old.status else null end,
    case when tg_op='UPDATE' then old.notes else null end,new.status,new.notes,new.version);
  return new;
end;
$$;
revoke all on function public.audit_care_arrangement_report() from public, anon, authenticated;
create trigger audit_care_arrangement_report after insert or update on public.care_arrangement_reports
  for each row execute function public.audit_care_arrangement_report();

alter table public.care_arrangements enable row level security;
alter table public.care_arrangement_reports enable row level security;
alter table public.care_arrangement_report_revisions enable row level security;
revoke all on public.care_arrangements, public.care_arrangement_reports, public.care_arrangement_report_revisions from anon, authenticated;
-- Templates are immutable in this first batch. A later versioned-edit workflow must preserve old occurrences.
grant select, insert on public.care_arrangements to authenticated;
grant select, insert, update on public.care_arrangement_reports to authenticated;
grant select on public.care_arrangement_report_revisions to authenticated;
create policy "Owners read arrangements" on public.care_arrangements for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners create arrangements" on public.care_arrangements for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners read arrangement reports" on public.care_arrangement_reports for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners create arrangement reports" on public.care_arrangement_reports for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners correct arrangement reports" on public.care_arrangement_reports for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Owners read report revisions" on public.care_arrangement_report_revisions for select to authenticated using ((select auth.uid()) = user_id);
commit;
