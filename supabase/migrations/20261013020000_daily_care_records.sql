-- Dated observations are separate from permanent profiles and existing medical visits.
begin;
create table public.care_daily_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  elderly_profile_id uuid not null,
  record_date date not null default (now() at time zone 'Asia/Taipei')::date
    check (record_date >= date '1800-01-01' and record_date <= (now() at time zone 'Asia/Taipei')::date),
  category text not null default 'general' check (category in ('general', 'meals', 'water', 'medication', 'sleep', 'discomfort', 'activity', 'incident')),
  notes text not null check (char_length(btrim(notes, E' \n\r\t')) between 1 and 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (elderly_profile_id, user_id) references public.elderly_profiles(id, user_id) on delete cascade
);
create index care_daily_records_profile_date_idx on public.care_daily_records(user_id, elderly_profile_id, record_date desc, created_at desc, id desc);
alter table public.care_daily_records enable row level security;
revoke all on public.care_daily_records from anon;
grant select, insert, update on public.care_daily_records to authenticated;
revoke delete on public.care_daily_records from authenticated;
create policy "Owners read daily care" on public.care_daily_records
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners create daily care" on public.care_daily_records
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners update daily care" on public.care_daily_records
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create function public.stamp_daily_care_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.id := old.id;
  new.user_id := old.user_id;
  new.elderly_profile_id := old.elderly_profile_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;
create trigger stamp_daily_care_update before update on public.care_daily_records
  for each row execute function public.stamp_daily_care_update();
commit;
