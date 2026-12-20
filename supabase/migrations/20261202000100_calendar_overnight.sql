-- Keep existing appointment history and storage; only recognize an explicit next-day end flag.
begin;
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
 if new.end_time is not null and (new.scheduled_time is null or (coalesce(new.details->>'end_next_day','')<>'true' and new.end_time<=new.scheduled_time) or new.end_time>=time '24:00' or extract(second from new.end_time)<>0) then raise check_violation; end if;
 if new.details ? 'end_next_day' and (new.details->>'end_next_day' is distinct from 'true'
 or coalesce(new.schedule_type,'') not in ('appointment','family_activity','other') or new.end_time is null or new.scheduled_time is null) then raise check_violation; end if;
 if jsonb_typeof(new.reminder_settings)<>'object' or not (new.reminder_settings ?& array['enabled','minutes_before'])
 or exists(select 1 from jsonb_object_keys(new.reminder_settings)k where k not in ('enabled','minutes_before'))
 or jsonb_typeof(new.reminder_settings->'enabled')<>'boolean' or jsonb_typeof(new.reminder_settings->'minutes_before')<>'number' or new.reminder_settings->>'minutes_before' not in ('0','5','10','15','30','60')
 or ((new.reminder_settings->>'enabled')::boolean and new.scheduled_time is null) then raise check_violation; end if;
 if new.schedule_type is not null then
  if new.category<>(case new.schedule_type when 'medication' then 'medication' when 'appointment' then 'appointment' when 'rehabilitation' then 'activity' when 'measurement' then 'health' when 'family_activity' then 'activity' else 'general' end) then raise check_violation; end if;
  allowed_fields:=case new.schedule_type when 'medication' then array['medication_name','dosage','route'] when 'appointment' then array['hospital','department','doctor','location'] when 'measurement' then array['measurement'] when 'daily_care' then array[]::text[] else array['location'] end;
  if new.schedule_type in ('appointment','family_activity','other') then allowed_fields:=array_append(allowed_fields,'end_next_day'); end if;
  required_fields:=case new.schedule_type when 'medication' then array['medication_name','dosage'] when 'appointment' then array['hospital','department'] when 'measurement' then array['measurement'] else array[]::text[] end;
  if exists(select 1 from jsonb_each(new.details)d where not d.key=any(allowed_fields) or jsonb_typeof(d.value)<>'string' or char_length(d.value#>>'{}')>300) then raise check_violation; end if;
  foreach fld in array required_fields loop if coalesce(btrim(new.details->>fld),'')='' then raise check_violation; end if;end loop;
  if new.schedule_type in ('medication','appointment','family_activity') and new.scheduled_time is null then raise check_violation; end if;
 end if;
 new.updated_at:=now();return new;
end;
$$;
commit;
