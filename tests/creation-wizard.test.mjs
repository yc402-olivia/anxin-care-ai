import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { creationErrors, relationshipValue, relationshipLabel, creationPayload, emptyCreationDraft, validateCreation, validateCreationBasic, validateMedicationAllergies } from "../app/care/creation.ts";

const minimum = () => ({ ...emptyCreationDraft, name: "測試長者", medication_allergy_status: "unknown", medication_allergy_confirmed: true });

test("an unselected allergy status cannot be submitted even with confirmation", () => {
  const blank = { ...emptyCreationDraft, name: "測試長者", medication_allergy_confirmed: true };
  assert.equal(validateCreation(blank), "請選擇藥物過敏情況。");
  assert.throws(() => creationPayload(blank), /請選擇藥物過敏情況/);
});

test("wizard accepts minimal data after explicit unknown allergy confirmation", () => {
  assert.equal(validateCreationBasic(minimum()), null);
  assert.equal(validateCreation(minimum()), null);
  assert.ok(validateCreation({ ...minimum(), medication_allergy_confirmed: false }));
  assert.ok(validateCreationBasic({ ...minimum(), name: "  " }));
  assert.ok(validateCreationBasic({ ...minimum(), birth_date: "2100-01-01" }));
  assert.ok(validateCreationBasic({ ...minimum(), creator_relationship: "admin" }));
  assert.ok(validateCreationBasic({ ...minimum(), creator_relationship: "toString" }));
  assert.equal(creationPayload(minimum()).medication_allergy_status, "unknown");
  assert.equal(creationPayload(minimum()).birth_date, null);
});

test("wizard submits structured values without granting roles or overwriting legacy notes", () => {
  const draft = { ...minimum(), name: "  林奶奶  ", birth_date: "1940-01-01", creator_relationship: "grandmother", chronic_conditions: ["高血壓", "自訂疾病", "高血壓"], medication_allergy_status: "known", medication_allergies: ["Penicillin"], mobility_status: "aids", care_notes: "  夜間起身需要協助  ", contact_mode: "other", emergency_name: "測試聯絡人", emergency_relationship: "女兒", emergency_phone: "02-12345678 分機 100" };
  assert.equal(validateCreation(draft), null);
  const payload = creationPayload(draft);
  assert.equal(payload.name, "林奶奶"); assert.deepEqual(payload.chronic_conditions, ["高血壓", "自訂疾病"]);
  assert.deepEqual(payload.medication_allergies, ["Penicillin"]); assert.equal(payload.emergency_phone, draft.emergency_phone);
  for (const key of ["contact_mode", "user_id", "primary_caregiver", "primary_caregiver_member_id", "allergies", "medical_conditions"]) assert.equal(key in payload, false);
  assert.equal(payload.completion_dismissed, true);
});

test("contact account shortcut never invents a phone; later omits unfinished contact", () => {
  const draft = { ...minimum(), contact_mode: "account", emergency_name: "測試帳號", emergency_phone: "" };
  assert.ok(validateCreation(draft));
  assert.ok(validateCreation({ ...draft, emergency_phone: "bad phone" }));
  assert.equal(validateCreation({ ...draft, contact_mode: "later" }), null);
  assert.equal(creationPayload({ ...draft, contact_mode: "later" }).emergency_name, "");
});

test("other disease chooser submits actual disease names, never the UI expansion flag", () => {
  const draft = { ...minimum(), chronic_conditions: ["高血壓", "其他疾病測試"], otherOpen: true };
  assert.equal(validateCreation(draft), null);
  const payload = creationPayload(draft);
  assert.deepEqual(payload.chronic_conditions, ["高血壓", "其他疾病測試"]);
  assert.equal("otherOpen" in payload, false);
  assert.deepEqual(creationPayload({ ...draft, otherOpen: false }).chronic_conditions, payload.chronic_conditions);
});

test("drug status and array validation preserve unknown versus none and known", () => {
  assert.ok(validateMedicationAllergies("known", []));
  assert.equal(validateMedicationAllergies("none", []), null);
  assert.equal(validateMedicationAllergies("unknown", []), null);
  assert.ok(validateMedicationAllergies("known", [" "]));
  assert.ok(validateMedicationAllergies("known", Array(31).fill("drug")));
  assert.ok(validateCreation({ ...minimum(), chronic_conditions: [" "] }));
  assert.equal("mobility_status" in creationPayload({ ...minimum(), mobility_status: "aids" }), false);
});

test("wizard migration preserves legacy data, persists new fields and keeps RLS", async () => {
  const db = new PGlite();
  const owner = "00000000-0000-0000-0000-000000000001";
  const other = "00000000-0000-0000-0000-000000000002";
  try {
    await db.exec(`create schema auth; create table auth.users(id uuid primary key); create role authenticated; create role anon;
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      insert into auth.users values ('${owner}'), ('${other}');`);
    for (const name of ["20261012000000_elderly_profiles.sql", "20261013000000_profile_details.sql"]) await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8"));
    const legacy = (await db.query("insert into public.elderly_profiles(name,user_id,allergies,medical_conditions,primary_caregiver,allergy_status) values ('舊長者',$1,'舊過敏備註','舊病史','舊照護者','known') returning *", [owner])).rows[0];
    await db.exec(await readFile(new URL("../supabase/migrations/20261013010000_creation_wizard.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../supabase/migrations/20261226000000_custom_relationship.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../supabase/migrations/20261226010000_medication_name_length.sql", import.meta.url), "utf8"));
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false);`);
    const old = (await db.query("select * from public.elderly_profiles where id=$1", [legacy.id])).rows[0];
    for (const key of ["allergies", "allergy_status", "medical_conditions", "primary_caregiver"]) assert.equal(old[key], legacy[key]);
    assert.equal(old.medication_allergy_status, "unknown"); assert.equal(old.medication_allergy_confirmed, false);
    const row = (await db.query("insert into public.elderly_profiles(name,creator_relationship,chronic_conditions,medication_allergy_status,medication_allergies,medication_allergy_confirmed,mobility_status,completion_dismissed) values ('新長者','grandmother',$1,'known',$2,true,'aids',true) returning *", [["自訂疾病"], ["Penicillin"]])).rows[0];
    assert.deepEqual(row.medication_allergies, ["Penicillin"]); assert.equal(row.creator_relationship, "grandmother");
    const draft={...minimum(),creator_relationship:relationshipValue("  媳婦  ")};
    assert.equal(validateCreationBasic(draft),null);
    const saved=await db.query("update public.elderly_profiles set creator_relationship=$1 where id=$2 returning creator_relationship",[creationPayload(draft).creator_relationship,row.id]);
    assert.equal(relationshipLabel(saved.rows[0].creator_relationship),"媳婦");
    assert.equal(relationshipLabel("grandmother"),"祖母");
    assert.equal(creationPayload(minimum()).creator_relationship,null);
    assert.equal(row.primary_caregiver_member_id, null); assert.equal(row.allergies, "");
    assert.equal((await db.query("select * from public.care_team_members")).rows.length, 0);
    await assert.rejects(db.query("update public.elderly_profiles set medication_allergies=$1 where id=$2", [[], row.id]));
    const longName="藥".repeat(512);
    assert.equal(validateCreation({...minimum(),medication_allergy_status:"known",medication_allergies:[longName]}),null);
    assert.ok(validateMedicationAllergies("known",[longName+"藥"]));
    const updated=await db.query("update public.elderly_profiles set medication_allergies=$1 where id=$2 returning medication_allergies",[[longName],row.id]);
    assert.deepEqual(updated.rows[0].medication_allergies,[longName]);
    for (const invalid of [[""], [null], ["x".repeat(513)], Array(31).fill("drug")]) await assert.rejects(db.query("update public.elderly_profiles set medication_allergies=$1 where id=$2", [invalid, row.id]));
    await assert.rejects(db.query("update public.elderly_profiles set creator_relationship='admin' where id=$1", [row.id]));
    await db.exec(`select set_config('request.jwt.claim.sub','${other}',false);`);
    assert.deepEqual((await db.query("select * from public.elderly_profiles")).rows, []);
    assert.deepEqual((await db.query("update public.elderly_profiles set medication_allergy_status='none' where id=$1 returning *", [row.id])).rows, []);
    await assert.rejects(db.query("insert into public.elderly_profiles(name,user_id) values ('越權',$1)", [owner]));
  } finally { await db.close(); }
});

test("field warnings track each missing answer and clear independently", () => {
  assert.deepEqual(Object.keys(creationErrors(emptyCreationDraft,1)),["name"]);
  const draft={...emptyCreationDraft,contact_mode:"other"};
  assert.deepEqual(Object.keys(creationErrors(draft,2)),["status","confirm","emergency_name","emergency_phone"]);
  draft.medication_allergy_status="known";
  draft.emergency_name="小林";
  assert.deepEqual(Object.keys(creationErrors(draft,2)),["drug","confirm","emergency_phone"]);
  assert.deepEqual(creationErrors(minimum(),2),{});
});
