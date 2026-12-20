import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';

export const identities = {
  admin: '00000000-0000-0000-0000-000000000001',
  outsider: '00000000-0000-0000-0000-000000000002',
  member: '00000000-0000-0000-0000-000000000003',
  caregiver: '00000000-0000-0000-0000-000000000004',
  caregiver2: '00000000-0000-0000-0000-000000000005',
};

/** Isolated PostgreSQL, not a real Supabase instance. Auth/storage DDL are minimal test stubs. */
export async function familyDatabase() {
  const db = new PGlite();
  await db.exec(`create schema auth; create table auth.users(id uuid primary key);
    create role anon; create role authenticated;
    grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key,bucket_id text,name text);
    create function storage.foldername(path text) returns text[] language sql immutable as $$select string_to_array(path,'/')$$;
  `);
  for (const id of Object.values(identities)) await db.query('insert into auth.users values ($1)', [id]);
  const directory = new URL('../../supabase/migrations/', import.meta.url);
  const names = (await readdir(directory)).filter(name => name.endsWith('.sql')).sort();
  async function apply(name) {
    const sql = await readFile(new URL(name, directory), 'utf8');
    // PGlite has built-in gen_random_uuid, but not Supabase's pgcrypto extension package.
    await db.exec(sql.replace('create extension if not exists pgcrypto;', ''));
  }
  for (const name of names.filter(name => name < '20261103')) await apply(name);
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${identities.admin}',false);`);
  const legacy = (await db.query("insert into public.elderly_profiles(name,care_notes,primary_caregiver,medical_conditions,emergency_phone) values ('合成測試對象',E'  原文照護提醒\\n保留空白  ','舊名冊文字','舊健康背景','test-only') returning *")).rows[0];
  const record = (await db.query("insert into public.care_daily_records(elderly_profile_id,notes) values ($1,'舊紀錄不應遺失') returning *", [legacy.id])).rows[0];
  const team=(await db.query("insert into public.care_team_members(elderly_profile_id,name,role,relationship) values ($1,'合成舊名冊','family','child') returning *",[legacy.id])).rows[0];
  const arrangement=(await db.query("insert into public.care_arrangements(elderly_profile_id,title,recurrence_type,effective_from,requires_confirmation) values ($1,'合成舊安排','daily',(now() at time zone 'Asia/Taipei')::date,true) returning *",[legacy.id])).rows[0];
  const report=(await db.query("insert into public.care_arrangement_reports(arrangement_id,elderly_profile_id,scheduled_date,status) values ($1,$2,(now() at time zone 'Asia/Taipei')::date,'completed') returning *",[arrangement.id,legacy.id])).rows[0];
  await db.exec('reset role');
  const visit=(await db.query("insert into public.care_visits(user_id,summary) values ($1,'合成原有看診摘要') returning *",[identities.admin])).rows[0];
  for (const name of names.filter(name => name >= '20261103')) await apply(name);
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${identities.admin}',false);`);
  const familyId = (await db.query('select family_id from public.elderly_profiles where id=$1', [legacy.id])).rows[0].family_id;
  return {
    db, legacy, record, familyId, team, arrangement, report, visit,
    async as(user) { await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]); },
  };
}
