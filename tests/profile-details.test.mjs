import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { basicProfileFromForm, emptyProfile, validateBasicProfile, validateProfileDetails } from "../app/care/profiles.ts";

test("fast creation submits only three fields and validates optional birthday", () => {
  const fields = new FormData();
  fields.set("name", "  測試長者  "); fields.set("primary_caregiver", "must-not-overwrite");
  assert.deepEqual(basicProfileFromForm(fields), { name: "測試長者", birth_date: null, care_notes: "" });
  assert.equal(validateBasicProfile(basicProfileFromForm(fields)), null);
  fields.set("birth_date", "not-a-date");
  assert.ok(validateBasicProfile(basicProfileFromForm(fields)));
});

test("health validation distinguishes unknown, none and known without deleting notes", () => {
  const input = { ...emptyProfile, name: "測試", chronic_conditions: ["自訂疾病"], allergy_status: "unknown", mobility_status: "aids", emergency_relationship: "女兒", primary_caregiver_member_id: null };
  assert.equal(validateProfileDetails(input), null);
  assert.equal(validateProfileDetails({ ...input, allergy_status: "none" }), null);
  assert.ok(validateProfileDetails({ ...input, allergy_status: "known" }));
  assert.equal(validateProfileDetails({ ...input, allergy_status: "known", allergies: "原有備註" }), null);
  assert.ok(validateProfileDetails({ ...input, chronic_conditions: Array(31).fill("疾病") }));
  assert.ok(validateProfileDetails({ ...input, mobility_status: "invalid" }));
  assert.ok(validateProfileDetails({ ...input, emergency_phone: "bad number" }));
  assert.equal(validateProfileDetails({ ...input, emergency_phone: "舊版電話備註" }, "舊版電話備註"), null);
  assert.equal(validateProfileDetails({ ...input, emergency_phone: "02-12345678 分機 100" }), null);
});

test("additive details migration preserves legacy data and enforces real profile-specific care team references", async () => {
  const db = new PGlite();
  const owner = "00000000-0000-0000-0000-000000000001";
  const other = "00000000-0000-0000-0000-000000000002";
  try {
    await db.exec(`create schema auth; create table auth.users(id uuid primary key); create role authenticated; create role anon;
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
      insert into auth.users values ('${owner}'), ('${other}');`);
    await db.exec(await readFile(new URL("../supabase/migrations/20261012000000_elderly_profiles.sql", import.meta.url), "utf8"));
    const legacy = (await db.query("insert into public.elderly_profiles(name,user_id,primary_caregiver,medical_conditions,allergies,emergency_name,emergency_phone,mobility_notes,dietary_notes) values ('舊長者',$1,'舊照護者','舊健康備註','舊過敏','舊聯絡人','0912345678','舊行動備註','舊飲食備註') returning *", [owner])).rows[0];
    await db.exec(await readFile(new URL("../supabase/migrations/20261013000000_profile_details.sql", import.meta.url), "utf8"));
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false);`);
    const old = (await db.query("select * from public.elderly_profiles where id=$1", [legacy.id])).rows[0];
    for (const key of ["primary_caregiver", "medical_conditions", "allergies", "emergency_name", "emergency_phone", "mobility_notes", "dietary_notes"]) assert.equal(old[key], legacy[key]);
    assert.equal(old.allergy_status, "known");
    const created = (await db.query("insert into public.elderly_profiles(name) values ('快速建立') returning *")).rows[0];
    assert.equal(created.allergy_status, "unknown"); assert.deepEqual(created.chronic_conditions, []);
    const member = (await db.query("insert into public.care_team_members(elderly_profile_id,name,role,relationship) values ($1,'測試家屬','family','child') returning *", [legacy.id])).rows[0];
    await db.query("update public.elderly_profiles set primary_caregiver_member_id=$1, chronic_conditions=$2, mobility_status='aids', emergency_relationship='子女', completion_dismissed=true where id=$3", [member.id, ["高血壓", "自訂疾病"], legacy.id]);
    const saved = (await db.query("select * from public.elderly_profiles where id=$1", [legacy.id])).rows[0];
    assert.equal(saved.primary_caregiver_member_id, member.id); assert.equal(saved.completion_dismissed, true); assert.deepEqual(saved.chronic_conditions, ["高血壓", "自訂疾病"]);
    assert.equal(saved.primary_caregiver, "舊照護者");
    await assert.rejects(db.query("update public.elderly_profiles set primary_caregiver_member_id=$1 where id=$2", [member.id, created.id]));
    await assert.rejects(db.query("update public.elderly_profiles set chronic_conditions=$1 where id=$2", [[""], legacy.id]));
    await assert.rejects(db.query("update public.elderly_profiles set allergy_status='invalid' where id=$1", [legacy.id]));
    await assert.rejects(db.query("update public.elderly_profiles set allergy_status='known' where id=$1", [created.id]));
    await assert.rejects(db.query("insert into public.care_team_members(elderly_profile_id,name,role,relationship) values ($1,'wrong role','professional','child')", [legacy.id]));
    const edited = (await db.query("update public.care_team_members set name='修改後家屬', user_id=$1, elderly_profile_id=$2 where id=$3 returning *", [other, created.id, member.id])).rows[0];
    assert.equal(edited.name, "修改後家屬"); assert.equal(edited.user_id, owner); assert.equal(edited.elderly_profile_id, legacy.id);
    await db.exec(`select set_config('request.jwt.claim.sub','${other}',false);`);
    assert.deepEqual((await db.query("select * from public.care_team_members")).rows, []);
    assert.deepEqual((await db.query("update public.care_team_members set name='越權' where id=$1 returning *", [member.id])).rows, []);
    await assert.rejects(db.query("insert into public.care_team_members(elderly_profile_id,name,role,relationship) values ($1,'越權建立','family','other')", [legacy.id]));
    await db.exec("set role anon;"); await assert.rejects(db.query("select * from public.care_team_members"));
  } finally { await db.close(); }
});
