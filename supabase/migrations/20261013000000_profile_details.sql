-- Additive profile management. Existing text fields and appointment data stay intact.
begin;
alter table public.elderly_profiles
  add column chronic_conditions text[] not null default '{}',
  add column allergy_status text not null default 'unknown' check (allergy_status in ('known', 'none', 'unknown')),
  add column mobility_status text check (mobility_status in ('independent', 'aids', 'assisted', 'wheelchair', 'bedridden')),
  add column emergency_relationship text not null default '' check (char_length(emergency_relationship) <= 80),
  add column completion_dismissed boolean not null default false,
  add column primary_caregiver_member_id uuid,
  add constraint elderly_profiles_owner_identity unique (id, user_id),
  add constraint elderly_profiles_conditions_count check (cardinality(chronic_conditions) <= 30);

-- Preserve every legacy allergy description; no allergy is inferred from an empty field.
update public.elderly_profiles set allergy_status = 'known' where btrim(allergies) <> '';
alter table public.elderly_profiles add constraint elderly_profiles_known_allergy_details
  check (allergy_status <> 'known' or btrim(allergies) <> '');

create table public.care_team_members (
  id uuid primary key default gen_random_uuid(),
  elderly_profile_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  role text not null check (role in ('family', 'professional')),
  relationship text not null check (relationship in ('spouse', 'child', 'sibling', 'grandchild', 'relative', 'other', 'caregiver')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, elderly_profile_id, user_id),
  foreign key (elderly_profile_id, user_id) references public.elderly_profiles(id, user_id) on delete cascade,
  check ((role = 'professional' and relationship = 'caregiver') or (role = 'family' and relationship <> 'caregiver'))
);
create index care_team_profile_idx on public.care_team_members(user_id, elderly_profile_id);
alter table public.elderly_profiles add constraint elderly_profiles_primary_member_fk
  foreign key (primary_caregiver_member_id, id, user_id)
  references public.care_team_members(id, elderly_profile_id, user_id);
alter table public.care_team_members enable row level security;
revoke all on public.care_team_members from anon;
grant select, insert, update on public.care_team_members to authenticated;
revoke delete on public.care_team_members from authenticated;
create policy "Owners read care team" on public.care_team_members
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners create care team" on public.care_team_members
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners update care team" on public.care_team_members
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create function public.stamp_care_team_update() returns trigger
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
create trigger stamp_care_team_update before update on public.care_team_members
  for each row execute function public.stamp_care_team_update();

-- Bound individual custom conditions as well as the list length.
create function public.validate_profile_conditions() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from unnest(new.chronic_conditions) as c where c is null or char_length(btrim(c)) not between 1 and 80) then
    raise exception 'Invalid chronic condition';
  end if;
  return new;
end;
$$;
create trigger validate_profile_conditions before insert or update on public.elderly_profiles
  for each row execute function public.validate_profile_conditions();
commit;
