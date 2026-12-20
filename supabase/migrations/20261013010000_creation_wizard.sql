-- Two-step creation, additive only. General allergy notes remain separate from medication allergies.
begin;
alter table public.elderly_profiles
  add column creator_relationship text check (creator_relationship in ('father','mother','grandfather','grandmother','maternal_grandfather','maternal_grandmother','family','professional','other')),
  add column medication_allergy_status text not null default 'unknown' check (medication_allergy_status in ('known','none','unknown')),
  add column medication_allergies text[] not null default '{}',
  add column medication_allergy_confirmed boolean not null default false,
  add constraint elderly_medication_allergy_count check (cardinality(medication_allergies) <= 30),
  add constraint elderly_known_medication_details check (medication_allergy_status <> 'known' or cardinality(medication_allergies) > 0);
create function public.validate_medication_allergies() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from unnest(new.medication_allergies) as a where a is null or char_length(btrim(a)) not between 1 and 80) then
    raise exception 'Invalid medication allergy entry';
  end if;
  return new;
end;
$$;
create trigger validate_medication_allergies before insert or update on public.elderly_profiles
  for each row execute function public.validate_medication_allergies();
-- Keep the existing owner-only RLS. This relationship field grants no access or caregiver role.
commit;
