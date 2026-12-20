-- Backward-compatible storage for historical rows. Apply only after staging/medical review plan.
begin;
alter table public.care_health_measurements add column details jsonb;
alter table public.care_health_measurements drop constraint app_measurement_format;

-- Existing unit/shape constraint calls this function. No clinical alert ranges are DB limits.
create or replace function care_private.valid_measurement(kind text,value jsonb,unit text) returns boolean
language sql immutable set search_path='' as $$
  select coalesce(case kind
    when 'blood_pressure' then unit='mmHg'
    when 'temperature' then unit in ('°C','°F')
    when 'weight' then unit='kg'
    when 'blood_glucose' then unit in ('mg/dL','mmol/L')
    when 'pulse' then unit='bpm'
    when 'oxygen_saturation' then unit='%'
    when 'respiratory_rate' then unit='次/分'
    else false end,false)
  and case when value='{"unavailable":true}'::jsonb then true
    when kind='blood_pressure' then value - 'systolic' - 'diastolic'='{}'::jsonb
      and jsonb_typeof(value->'systolic')='number' and jsonb_typeof(value->'diastolic')='number'
    else value - 'value'='{}'::jsonb and jsonb_typeof(value->'value')='number'
  end
$$;
create function care_private.valid_health_write(kind text,value jsonb,unit text,details jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare quality text:=coalesce(details->>'quality','VALID'); a numeric; b numeric; digits integer;
begin
  if details is not null and (
    jsonb_typeof(details)<>'object' or octet_length(details::text)>4000
    or details->>'assessment_mode' is distinct from 'record_only'
    or details->'assessment' is distinct from '{"reference":"NOT_ASSESSED","clinical":"NOT_ASSESSED","labels":[]}'::jsonb
    or jsonb_typeof(details->'original') is distinct from 'array'
    or details->>'quality' is null
  ) then return false; end if;
  if quality not in ('VALID','UNVERIFIED','FAILED') or not coalesce(care_private.valid_measurement(kind,value,unit),false) then return false; end if;
  if value='{"unavailable":true}'::jsonb then return quality='FAILED' and details->'normalized'='null'::jsonb; end if;
  if quality='FAILED' then return false; end if;
  if kind='blood_pressure' then
    a:=(value->>'systolic')::numeric; b:=(value->>'diastolic')::numeric;
    if not (a between 0 and 99999999 and b between 0 and 99999999 and trunc(a)=a and trunc(b)=b) then return false; end if;
    if quality='VALID' and (a<=b or b=0 or a>=1000 or b>=1000) then return false; end if;
  else
    a:=(value->>'value')::numeric;
    digits:=case when kind in ('weight','blood_glucose') then 3 else 2 end;
    if not (a>=0 and a<100000000 and round(a,digits)=a)
      or (kind='weight' and a=0) or (kind='oxygen_saturation' and a>100) then return false; end if;
    if quality='VALID' and (a=0 or (kind='temperature' and ((unit='°C' and a between 90 and 110) or (unit='°F' and a between 28 and 45)))) then return false; end if;
  end if;
  if quality='UNVERIFIED' then
    return coalesce(jsonb_typeof(details->'confirmed_at')='string' and details->'normalized'='null'::jsonb,false);
  end if;
  return true;
end
$$;
revoke all on function care_private.valid_health_write(text,jsonb,text,jsonb) from public,anon;
grant execute on function care_private.valid_health_write(text,jsonb,text,jsonb) to authenticated;
alter table public.care_health_measurements add constraint app_health_write check (measured_at<=now() and care_private.valid_health_write(measurement_type,value,unit,details) is true) not valid;
commit;
