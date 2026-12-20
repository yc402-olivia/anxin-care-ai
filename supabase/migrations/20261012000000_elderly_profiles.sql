-- Batch 1: private elderly profiles. Existing visit/document tables are untouched.
begin;

create table public.elderly_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  birth_date date check (birth_date >= date '1800-01-01' and birth_date <= current_date),
  primary_caregiver text not null default '' check (char_length(primary_caregiver) <= 120),
  emergency_name text not null default '' check (char_length(emergency_name) <= 120),
  emergency_phone text not null default '' check (char_length(emergency_phone) <= 120),
  care_notes text not null default '' check (char_length(care_notes) <= 2000),
  allergies text not null default '' check (char_length(allergies) <= 2000),
  medical_conditions text not null default '' check (char_length(medical_conditions) <= 2000),
  mobility_notes text not null default '' check (char_length(mobility_notes) <= 2000),
  dietary_notes text not null default '' check (char_length(dietary_notes) <= 2000),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index elderly_profiles_owner_idx on public.elderly_profiles (user_id, archived_at, created_at);
alter table public.elderly_profiles enable row level security;
revoke all on public.elderly_profiles from anon;
grant select, insert, update on public.elderly_profiles to authenticated;
revoke delete on public.elderly_profiles from authenticated;

create policy "Owners read elderly profiles" on public.elderly_profiles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners create elderly profiles" on public.elderly_profiles
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners update elderly profiles" on public.elderly_profiles
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create function public.stamp_elderly_profile_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Ownership and the original creation timestamp cannot be rewritten.
  new.id := old.id;
  new.user_id := old.user_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;
create trigger stamp_elderly_profile_update before update on public.elderly_profiles
  for each row execute function public.stamp_elderly_profile_update();

commit;
