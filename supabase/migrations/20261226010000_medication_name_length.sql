create or replace function public.validate_medication_allergies() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from unnest(new.medication_allergies) as a where a is null or char_length(btrim(a)) not between 1 and 512) then
    raise exception 'Invalid medication allergy entry';
  end if;
  return new;
end;
$$;
