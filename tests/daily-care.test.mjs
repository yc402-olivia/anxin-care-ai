import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { basicProfileFromForm } from "../app/care/profiles.ts";
import { creationPayload, emptyCreationDraft } from "../app/care/creation.ts";
import { careRecordToday, dailyCarePayload, validateDailyCare, loadDailyCare, saveDailyCare } from "../app/care/dailyCare.ts";

const owner = "00000000-0000-0000-0000-000000000001";
const other = "00000000-0000-0000-0000-000000000002";
const original = "  夜間起床需要攙扶\n外出需要輪椅\n聽力較弱，說話請放慢\n";

test("care instructions preserve original whitespace and line breaks in creation and editing", () => {
  const fields = new FormData(); fields.set("name", "測試"); fields.set("care_notes", original);
  assert.equal(basicProfileFromForm(fields).care_notes, original);
  const payload = creationPayload({ ...emptyCreationDraft, name: "測試", care_notes: original, medication_allergy_status: "unknown", medication_allergy_confirmed: true, mobility_status: "wheelchair" });
  assert.equal(payload.care_notes, original);
  assert.equal("mobility_status" in payload, false);
});

test("daily observations validate dates/categories/content without altering permanent profiles", () => {
  assert.equal(careRecordToday(new Date("2026-10-12T18:00:00Z")), "2026-10-13");
  const input = { record_date: "2026-10-12", category: "activity", notes: original, care_notes: "should not overwrite", mobility_status: "aids", user_id: "untrusted" };
  assert.equal(validateDailyCare(input, "2026-10-12"), null);
  assert.deepEqual(dailyCarePayload(input), { record_date: "2026-10-12", category: "activity", notes: original });
  for (const change of [{ record_date: "2026-02-30" }, { record_date: "2026-10-13" }, { record_date: "1799-01-01" }, { category: "toString" }, { category: "invalid" }, { notes: " \n\t " }, { notes: "x".repeat(4001) }]) assert.ok(validateDailyCare({ ...input, ...change }, "2026-10-12"));
  assert.equal(validateDailyCare({ ...input, category: "incident", notes: "今天發生跌倒事件。" }, "2026-10-12"), null);
});

test("daily database records persist, isolate owners and preserve legacy profile data", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create schema auth; create table auth.users(id uuid primary key); create role authenticated; create role anon;
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      insert into auth.users values ('${owner}'), ('${other}');`);
    for (const name of ["20261012000000_elderly_profiles.sql", "20261013000000_profile_details.sql", "20261013010000_creation_wizard.sql"]) await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8"));
    const legacy = (await db.query("insert into public.elderly_profiles(name,user_id,care_notes,mobility_status,mobility_notes,medical_conditions) values ('測試',$1,$2,'aids','原有行動備註','原有醫療備註') returning *", [owner, original])).rows[0];
    const second = (await db.query("insert into public.elderly_profiles(name,user_id) values ('第二對象',$1) returning *", [owner])).rows[0];
    const stranger = (await db.query("insert into public.elderly_profiles(name,user_id) values ('其他帳號',$1) returning *", [other])).rows[0];
    await db.exec(await readFile(new URL("../supabase/migrations/20261013020000_daily_care_records.sql", import.meta.url), "utf8"));
    assert.deepEqual((await db.query("select * from public.elderly_profiles where id=$1", [legacy.id])).rows[0], legacy);
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false);`);
    const input = dailyCarePayload({ record_date: careRecordToday(), category: "activity", notes: "今天走路比平常不穩。\n今天上下床需要額外協助。" });
    const record = (await db.query("insert into public.care_daily_records(elderly_profile_id,record_date,category,notes) values ($1,$2,$3,$4) returning *", [legacy.id, input.record_date, input.category, input.notes])).rows[0];
    assert.equal(record.user_id, owner);
    // A new read models refresh; both original text and dated observations persist.
    assert.equal((await db.query("select notes from public.care_daily_records where id=$1", [record.id])).rows[0].notes, input.notes);
    assert.equal((await db.query("select care_notes from public.elderly_profiles where id=$1", [legacy.id])).rows[0].care_notes, original);
    assert.deepEqual((await db.query("select id from public.care_daily_records where elderly_profile_id=$1", [second.id])).rows, []);
    const edited = "  新照護提醒\n保持原樣\n";
    await db.query("update public.elderly_profiles set care_notes=$1 where id=$2", [edited, legacy.id]);
    const saved = (await db.query("select * from public.elderly_profiles where id=$1", [legacy.id])).rows[0];
    assert.equal(saved.care_notes, edited);
    for (const field of ["mobility_status", "mobility_notes", "medical_conditions", "allergies", "primary_caregiver", "emergency_phone"]) assert.equal(saved[field], legacy[field]);
    const revised = "今天外出時使用輪椅。\n今天發生跌倒事件。";
    await db.query("update public.care_daily_records set notes=$1,category='incident' where id=$2", [revised, record.id]);
    assert.equal((await db.query("select notes from public.care_daily_records where id=$1", [record.id])).rows[0].notes, revised);
    const immutable = (await db.query("update public.care_daily_records set elderly_profile_id=$1,user_id=$2,id=$3,created_at='2000-01-01' where id=$4 returning *", [second.id, other, other, record.id])).rows[0];
    for (const key of ["elderly_profile_id", "user_id", "id", "created_at"]) assert.deepEqual(immutable[key], record[key]);
    await assert.rejects(db.query("insert into public.care_daily_records(elderly_profile_id) values ($1)", [legacy.id]));
    for (const note of [" \n\t ", "x".repeat(4001)]) await assert.rejects(db.query("insert into public.care_daily_records(elderly_profile_id,notes) values ($1,$2)", [legacy.id, note]));
    await assert.rejects(db.query("insert into public.care_daily_records(elderly_profile_id,notes,category) values ($1,'test','invalid')", [legacy.id]));
    await assert.rejects(db.query("insert into public.care_daily_records(elderly_profile_id,notes,record_date) values ($1,'test','2100-01-01')", [legacy.id]));
    await assert.rejects(db.query("insert into public.care_daily_records(elderly_profile_id,notes) values ($1,'wrong owner')", [stranger.id]));
    await assert.rejects(db.query("insert into public.care_daily_records(elderly_profile_id,user_id,notes) values ($1,$2,'spoof owner')", [stranger.id, other]));
    await assert.rejects(db.query("delete from public.care_daily_records where id=$1", [record.id]));
    await db.exec(`select set_config('request.jwt.claim.sub','${other}',false);`);
    assert.deepEqual((await db.query("select * from public.care_daily_records")).rows, []);
    assert.deepEqual((await db.query("update public.care_daily_records set notes='unauthorized' where id=$1 returning id", [record.id])).rows, []);
    await assert.rejects(db.query("insert into public.care_daily_records(elderly_profile_id,notes) values ($1,'wrong profile')", [legacy.id]));
    await db.query("insert into public.care_daily_records(elderly_profile_id,notes) values ($1,'另一帳號紀錄')", [stranger.id]);
    assert.equal((await db.query("select * from public.care_daily_records")).rows.length, 1);
    await db.exec("set role anon");
    await assert.rejects(db.query("select * from public.care_daily_records"));
  } finally { await db.close(); }
});

test("active UI removes mobility dropdown and focuses the existing optional notes field", async () => {
  const source = (await Promise.all(["CareInfoFields.tsx", "ElderCreationWizard.tsx", "ProfileManagement.tsx"].map(name => readFile(new URL(`../app/care/${name}`, import.meta.url), "utf8")))).join("\n");
  assert.doesNotMatch(source, /MobilityStatusSelector|name="mobility_status"|mobility_status:/);
  assert.match(source, /querySelector<HTMLTextAreaElement>\('textarea\[name="care_notes"\]'/);
  const card = await readFile(new URL("../app/care/CareInstructions.tsx", import.meta.url), "utf8");
  assert.match(card, /if \(!notes\.trim\(\)\) return editable \? <EmptyCareInstructionsState/);
  assert.match(card, /尚未填寫照護注意事項/);
  assert.match(card, /\{editable&&<button/);
  assert.match(card, /className="care-note-text">\{notes\}/);
});

test("daily API uses owner/profile filters, paginates, handles errors and retries idempotently", async () => {
  const calls = [];
  let mode = "read";
  const input = { record_date: careRecordToday(), category: "general", notes: "測試\n原樣" };
  const resultRow = { ...input, id: "record-id", user_id: owner, elderly_profile_id: "profile-id" };
  const client = { from(table) {
    const call = { table, filters: [], orders: [], range: null, insert: null, update: null }; calls.push(call);
    const query = {
      select() { return query; }, eq(k, v) { call.filters.push([k, v]); return query; },
      order(k, v) { call.orders.push([k, v]); return query; }, range(a, b) { call.range = [a, b]; return query; },
      insert(payload) { call.insert = payload; return query; }, update(payload) { call.update = payload; return query; },
      single() {
        if (call.update && mode !== "error") Object.assign(resultRow, call.update);
        return Promise.resolve(call.insert && mode === "duplicate" ? { data: null, error: { code: "23505" } } : mode === "error" ? { data: null, error: { code: "TEST_FAILURE" } } : { data: resultRow, error: null });
      },
      then(resolve) { return Promise.resolve(mode === "error" ? { data: null, error: { code: "TEST_FAILURE" } } : { data: Array.from({ length: 21 }, (_, i) => ({ ...resultRow, id: String(i) })), error: null }).then(resolve); },
    }; return query;
  } };
  const page = await loadDailyCare(client, owner, "profile-id", 20);
  assert.equal(page.records.length, 20); assert.equal(page.more, true);
  assert.deepEqual(calls[0].filters, [["user_id", owner], ["elderly_profile_id", "profile-id"]]);
  assert.deepEqual(calls[0].range, [20, 40]);
  await saveDailyCare(client, owner, "profile-id", "record-id", { ...input, mobility_status: "aids" }, true);
  assert.deepEqual(calls[1].update, input); assert.ok(calls[1].filters.some(([k, v]) => k === "id" && v === "record-id"));
  mode = "duplicate";
  assert.equal((await saveDailyCare(client, owner, "profile-id", "record-id", input, false)).id, "record-id");
  assert.deepEqual(calls[2].insert, { ...input, id: "record-id", user_id: owner, elderly_profile_id: "profile-id" });
  const changed = { ...input, notes: "不確定回應後修改內容再重試" };
  assert.equal((await saveDailyCare(client, owner, "profile-id", "record-id", changed, false)).notes, changed.notes);
  assert.deepEqual(calls.at(-1).update, changed);
  mode = "error";
  await assert.rejects(loadDailyCare(client, owner, "profile-id"));
  await assert.rejects(saveDailyCare(client, owner, "profile-id", "record-id", input, false));
});
