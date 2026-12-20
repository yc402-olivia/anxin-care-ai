import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { arrangementOccursOn, arrangementPayload, arrangementStatus, careWeekday, createArrangement, loadTodayArrangements, saveArrangementReport, validateArrangement } from "../app/care/arrangements.ts";
import { careRecordToday } from "../app/care/dailyCare.ts";

const owner = "00000000-0000-0000-0000-000000000001";
const other = "00000000-0000-0000-0000-000000000002";
const input = { title: "  下午散步  ", description: "依當天情況安排\n原文保留", category: "activity", scheduled_time: "15:00", recurrence_type: "daily", recurrence_days: [], scheduled_date: null, requires_confirmation: true, effective_from: "2026-10-13", effective_until: null };
const item = { ...input, id: "arrangement", elderly_profile_id: "profile", user_id: owner, is_active: true };

test("arrangements generate daily, weekly and single occurrences without materializing future reports", () => {
  assert.equal(arrangementOccursOn(item, "2026-10-12"), false);
  assert.equal(arrangementOccursOn(item, "2026-10-13"), true);
  assert.equal(arrangementOccursOn({ ...item, effective_until: "2026-10-15" }, "2026-10-16"), false);
  assert.equal(arrangementOccursOn({ ...item, is_active: false }, "2026-10-13"), false);
  const weekly = { ...item, recurrence_type: "weekly", recurrence_days: [1, 3, 5] };
  assert.equal(arrangementOccursOn(weekly, "2026-10-13"), false);
  assert.equal(arrangementOccursOn(weekly, "2026-10-14"), true);
  assert.equal(arrangementOccursOn(weekly, "2026-10-16"), true);
  assert.equal(arrangementOccursOn(weekly, "2026-10-18"), false);
  const once = { ...item, recurrence_type: "once", scheduled_date: "2026-10-14", effective_from: "2026-10-14", effective_until: "2026-10-14" };
  assert.equal(arrangementOccursOn(once, "2026-10-14"), true);
  assert.equal(arrangementOccursOn(once, "2026-10-15"), false);
  assert.equal(arrangementOccursOn(item, "2026-02-30"), false);
});
test("recurrence dates follow Taiwan midnight and never shift date-only weekdays", () => {
  assert.equal(careRecordToday(new Date("2026-10-12T15:59:59Z")), "2026-10-12");
  assert.equal(careRecordToday(new Date("2026-10-12T16:00:00Z")), "2026-10-13");
  assert.equal(careWeekday("2026-10-13"), 2);
  assert.equal(careWeekday("2026-10-18"), 0);
  assert.throws(() => careWeekday("2026-02-30"));
});
test("arrangement validation rejects invalid schedules and whitelists persisted fields", () => {
  assert.equal(validateArrangement(input), null);
  assert.equal(validateArrangement({ ...input, recurrence_type: "weekly", recurrence_days: [1, 3, 5] }), null);
  assert.equal(validateArrangement({ ...input, recurrence_type: "once", scheduled_date: input.effective_from, effective_until: input.effective_from }), null);
  for (const change of [{ title: " \n " }, { title: "x".repeat(121) }, { description: "x".repeat(2001) }, { category: "toString" }, { scheduled_time: "24:00" }, { scheduled_time: "12:99" }, { recurrence_type: "invalid" }, { effective_from: "2026-02-30" }, { effective_until: "2026-10-12" }, { recurrence_type: "weekly", recurrence_days: [] }, { recurrence_type: "weekly", recurrence_days: [1, 1] }, { recurrence_type: "weekly", recurrence_days: [7] }, { recurrence_type: "weekly", recurrence_days: [null] }, { scheduled_date: "2026-10-13" }, { requires_confirmation: "yes" }]) assert.ok(validateArrangement({ ...input, ...change }));
  assert.deepEqual(arrangementPayload({ ...input, user_id: other, reported_by: other, care_notes: "do not modify" }), { ...input, title: "下午散步" });
});
test("absence and reminder-only statuses are neutral and medication completion is self-reported", () => {
  assert.equal(arrangementStatus(item), "尚未回報");
  assert.equal(arrangementStatus({ ...item, requires_confirmation: false }), "提醒即可，不需回報");
  assert.equal(arrangementStatus(item, { status: "completed" }), "已回報完成");
  assert.equal(arrangementStatus({ ...item, category: "medication" }, { status: "completed" }), "已回報服用");
  assert.equal(arrangementStatus(item, { status: "not_done" }), "今天未執行");
  assert.equal(arrangementStatus(item, { status: "pending_later" }), "稍後回報");
});

test("arrangement/report database isolates owners, prevents duplicates and preserves correction history", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create schema auth; create table auth.users(id uuid primary key); create role authenticated; create role anon;
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      insert into auth.users values ('${owner}'), ('${other}');`);
    for (const name of ["20261012000000_elderly_profiles.sql", "20261013000000_profile_details.sql", "20261013010000_creation_wizard.sql", "20261013020000_daily_care_records.sql"]) await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8"));
    const legacy = (await db.query("insert into public.elderly_profiles(user_id,name,care_notes) values ($1,'既有測試','原有提醒') returning *", [owner])).rows[0];
    const stranger = (await db.query("insert into public.elderly_profiles(user_id,name) values ($1,'另一帳號') returning *", [other])).rows[0];
    await db.query("insert into public.care_daily_records(user_id,elderly_profile_id,notes) values ($1,$2,'原有每日紀錄')", [owner, legacy.id]);
    await db.exec(await readFile(new URL("../supabase/migrations/20261013030000_care_arrangements.sql", import.meta.url), "utf8"));
    assert.deepEqual((await db.query("select * from public.elderly_profiles where id=$1", [legacy.id])).rows[0], legacy);
    assert.equal((await db.query("select notes from public.care_daily_records")).rows[0].notes, "原有每日紀錄");
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false);`);
    const today = (await db.query("select (now() at time zone 'Asia/Taipei')::date::text as day")).rows[0].day;
    const make = async (title, confirmation = true) => (await db.query("insert into public.care_arrangements(elderly_profile_id,title,recurrence_type,effective_from,scheduled_time,requires_confirmation) values ($1,$2,'daily',$3,'15:00',$4) returning *", [legacy.id, title, today, confirmation])).rows[0];
    const arrangement = await make("下午散步");
    const reminder = await make("午休提醒", false);
    assert.equal((await db.query("select * from public.care_arrangement_reports")).rows.length, 0);
    await assert.rejects(db.query("insert into public.care_arrangements(elderly_profile_id,title,recurrence_type,effective_from) values ($1,'跨帳號','daily',$2)", [stranger.id, today]));
    await assert.rejects(db.query("insert into public.care_arrangements(elderly_profile_id,title,recurrence_type,recurrence_days,effective_from) values ($1,'重複日','weekly','{1,1}',$2)", [legacy.id, today]));
    await assert.rejects(db.query("insert into public.care_arrangements(elderly_profile_id,title,recurrence_type,recurrence_days,effective_from) values ($1,'空星期','weekly','{}',$2)", [legacy.id, today]));
    await assert.rejects(db.query("insert into public.care_arrangements(elderly_profile_id,title,recurrence_type,effective_from,scheduled_date) values ($1,'不完整單次','once',$2,$2)", [legacy.id, today]));
    const report = (await db.query("insert into public.care_arrangement_reports(arrangement_id,elderly_profile_id,scheduled_date,status,reported_by,reported_at,arrangement_snapshot,actual_time,version) values ($1,$2,$3,'completed',$4,'2000-01-01','{\"title\":\"forged\"}','10:00',99) returning *", [arrangement.id, legacy.id, today, other])).rows[0];
    assert.equal(report.reported_by, owner); assert.equal(report.version, 1); assert.notEqual(report.reported_at.getFullYear(), 2000);
    assert.equal(report.actual_time, null); assert.equal(report.arrangement_snapshot.title, "下午散步");
    await assert.rejects(db.query("insert into public.care_arrangement_reports(arrangement_id,elderly_profile_id,scheduled_date,status) values ($1,$2,$3,'completed')", [arrangement.id, legacy.id, today]));
    await assert.rejects(db.query("insert into public.care_arrangement_reports(arrangement_id,elderly_profile_id,scheduled_date,status) values ($1,$2,$3,'completed')", [reminder.id, legacy.id, today]));
    await assert.rejects(db.query("insert into public.care_arrangement_reports(arrangement_id,elderly_profile_id,scheduled_date,status) values ($1,$2,'2100-01-01','completed')", [arrangement.id, legacy.id]));
    const wrongWeekday = (careWeekday(today) + 1) % 7;
    const weekly = (await db.query("insert into public.care_arrangements(elderly_profile_id,title,recurrence_type,recurrence_days,effective_from,requires_confirmation) values ($1,'非今日週期','weekly',$2,$3,true) returning id", [legacy.id, [wrongWeekday], today])).rows[0];
    await assert.rejects(db.query("insert into public.care_arrangement_reports(arrangement_id,elderly_profile_id,scheduled_date,status) values ($1,$2,$3,'completed')", [weekly.id, legacy.id, today]));
    const corrected = (await db.query("update public.care_arrangement_reports set status='not_done',notes='今天下雨，沒有外出。',reported_by=$1,arrangement_snapshot='{}',version=999 where id=$2 and version=1 returning *", [other, report.id])).rows[0];
    assert.equal(corrected.version, 2); assert.equal(corrected.reported_by, owner); assert.deepEqual(corrected.reported_at, report.reported_at);
    assert.deepEqual(corrected.arrangement_snapshot, report.arrangement_snapshot);
    assert.equal((await db.query("update public.care_arrangement_reports set status='completed' where id=$1 and version=1 returning id", [report.id])).rows.length, 0);
    const revisions = (await db.query("select * from public.care_arrangement_report_revisions order by version")).rows;
    assert.equal(revisions.length, 2); assert.equal(revisions[0].new_status, "completed"); assert.equal(revisions[1].previous_status, "completed");
    assert.equal(revisions[1].new_status, "not_done"); assert.equal(revisions[1].actor_user_id, owner);
    assert.equal((await db.query("select scheduled_time from public.care_arrangements where id=$1", [arrangement.id])).rows[0].scheduled_time, "15:00:00");
    await assert.rejects(db.query("update public.care_arrangements set scheduled_time='16:00' where id=$1", [arrangement.id]));
    await assert.rejects(db.query("delete from public.care_arrangement_reports where id=$1", [report.id]));
    await assert.rejects(db.query("update public.care_arrangement_report_revisions set actor_user_id=$1", [other]));
    await assert.rejects(db.query("select public.audit_care_arrangement_report()"));
    await db.exec(`select set_config('request.jwt.claim.sub','${other}',false);`);
    for (const table of ["care_arrangements", "care_arrangement_reports", "care_arrangement_report_revisions"]) assert.deepEqual((await db.query(`select * from public.${table}`)).rows, []);
    assert.equal((await db.query("update public.care_arrangement_reports set notes='unauthorized' where id=$1 returning id", [report.id])).rows.length, 0);
    await assert.rejects(db.query("insert into public.care_arrangement_reports(arrangement_id,elderly_profile_id,scheduled_date,status,user_id) values ($1,$2,$3,'completed',$4)", [arrangement.id, legacy.id, today, owner]));
    await db.exec("set role anon");
    for (const table of ["care_arrangements", "care_arrangement_reports", "care_arrangement_report_revisions"]) await assert.rejects(db.query(`select * from public.${table}`));
  } finally { await db.close(); }
});

test("arrangement API paginates today only, scopes reads and performs conflict-safe report writes", async () => {
  const calls = [];
  const today = careRecordToday();
  let mode = "read";
  const current = { ...item, effective_from: today, title: "下午散步" };
  const report = { id: "request", status: "completed", notes: "", arrangement_id: current.id, version: 1 };
  const client = { from(table) {
    const call = { table, filters: [], ors: [], orders: [], insert: null, update: null }; calls.push(call);
    const query = {
      select() { return query; }, eq(k, v) { call.filters.push([k, v]); return query; }, lte(k, v) { call.filters.push([k, v]); return query; },
      or(value) { call.ors.push(value); return query; }, in(k, v) { call.filters.push([k, v]); return query; },
      order(k, v) { call.orders.push([k, v]); return query; }, range(a, b) { call.range = [a, b]; return query; },
      insert(value) { call.insert = value; return query; }, update(value) { call.update = value; return query; },
      single() { return Promise.resolve(mode === "failure" ? { data: null, error: { code: "NETWORK" } } : mode === "duplicate" && call.insert ? { data: null, error: { code: "23505" } } : { data: table === "care_arrangements" ? { ...current, ...call.insert, ...arrangementPayload(input) } : report, error: null }); },
      maybeSingle() { return Promise.resolve({ data: mode === "conflict" ? null : report, error: null }); },
      then(resolve) { return Promise.resolve({ data: table === "care_arrangements" ? Array.from({ length: 31 }, (_, i) => ({ ...current, id: String(i) })) : [report], error: mode === "failure" ? { code: "NETWORK" } : null }).then(resolve); },
    }; return query;
  } };
  const page = await loadTodayArrangements(client, owner, "profile", today, 30);
  assert.equal(page.arrangements.length, 30); assert.equal(page.more, true); assert.deepEqual(calls[0].range, [30, 60]);
  assert.ok(calls[0].ors[1].includes(`recurrence_days.cs.{${careWeekday(today)}}`));
  assert.ok(calls[1].filters.some(([k, v]) => k === "scheduled_date" && v === today));
  assert.ok(calls.every(call => call.filters.some(([key, value]) => key === "user_id" && value === owner)));
  await createArrangement(client, owner, "profile", "new-template", input);
  assert.equal(calls.at(-1).insert.reported_by, undefined);
  await saveArrangementReport(client, owner, current, today, "completed", "", "request");
  const write = calls.at(-1).insert;
  assert.equal(write.status, "completed"); assert.equal(write.scheduled_date, today); assert.equal(write.reported_by, undefined); assert.equal(write.arrangement_snapshot, undefined);
  await saveArrangementReport(client, owner, current, today, "not_done", "下雨", "request", report);
  assert.deepEqual(calls.at(-1).update, { status: "not_done", notes: "下雨" });
  assert.ok(calls.at(-1).filters.some(([key, value]) => key === "version" && value === 1));
  mode = "duplicate";
  assert.equal((await saveArrangementReport(client, owner, current, today, "completed", "", "request")).id, "request");
  await assert.rejects(saveArrangementReport(client, owner, current, today, "not_done", "different", "request"), /REPORT_CONFLICT/);
  mode = "conflict";
  await assert.rejects(saveArrangementReport(client, owner, current, today, "completed", "", "request", report), /REPORT_CONFLICT/);
  await assert.rejects(saveArrangementReport(client, owner, { ...current, requires_confirmation: false }, today, "completed", "", "request"), /REPORT_NOT_ALLOWED/);
  mode = "failure";
  await assert.rejects(loadTodayArrangements(client, owner, "profile", today));
  await assert.rejects(createArrangement(client, owner, "profile", "request", input));
  await assert.rejects(saveArrangementReport(client, owner, current, today, "completed", "", "request"));
});
