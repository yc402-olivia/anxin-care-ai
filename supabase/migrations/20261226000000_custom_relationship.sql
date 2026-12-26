alter table public.elderly_profiles
  drop constraint elderly_profiles_creator_relationship_check,
  add constraint elderly_profiles_creator_relationship_check check (
    creator_relationship in ('father','mother','grandfather','grandmother','maternal_grandfather','maternal_grandmother','family','professional','other')
    or (creator_relationship like 'custom:%' and char_length(substring(creator_relationship from 8)) between 1 and 40
        and btrim(substring(creator_relationship from 8)) <> '')
  );
