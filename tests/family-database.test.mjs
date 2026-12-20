import assert from 'node:assert/strict';
import test from 'node:test';
import { familyDatabase, identities as ids } from './helpers/family-db.mjs';

test('Phase 1 migration chain and live family permissions in isolated PostgreSQL', async t => {
  const fixture = await familyDatabase();
  const { db, legacy, record, familyId, as } = fixture;
  const rpc = async (sql, args = []) => (await db.query(sql, args)).rows[0];
  let member, caregiver, caregiver2, second, outsiderFamily, sharedRecord;
  try {
    await t.test('backfills family/author metadata without modifying original fields, dates or IDs', async () => {
      const saved = await rpc('select * from public.elderly_profiles where id=$1', [legacy.id]);
      for (const key of Object.keys(legacy)) assert.deepEqual(saved[key], legacy[key], key);
      const daily = await rpc('select * from public.care_daily_records where id=$1', [record.id]);
      for (const key of Object.keys(record)) assert.deepEqual(daily[key], record[key], key);
      assert.equal(daily.created_by, ids.admin); assert.equal(daily.event_time, null);
      for (const [table,key] of [['care_team_members','team'],['care_arrangements','arrangement'],['care_arrangement_reports','report']]) {
        const preserved=await rpc(`select * from public.${table} where id=$1`,[fixture[key].id]);
        // Additive Schedule metadata is allowed; every original value must stay byte/date equal.
        for(const column of Object.keys(fixture[key])) assert.deepEqual(preserved[column],fixture[key][column],`${table}.${column}`);
      }
      await db.exec('reset role');
      assert.deepEqual(await rpc('select * from public.care_visits where id=$1',[fixture.visit.id]),fixture.visit);
      await db.exec('set role authenticated');
      assert.equal((await rpc('select role from public.care_family_members where family_id=$1', [familyId])).role, 'admin');
      second = await rpc("insert into public.elderly_profiles(name) values('第二個對象') returning *");
      assert.equal(second.family_id, familyId);
      assert.equal((await rpc("select (public.create_care_family('第二家庭')).id")).id.length, 36);
      assert.equal((await db.query('select * from public.care_families')).rows.length, 2);
      await db.query('update public.elderly_profiles set archived_at=now() where id=$1',[second.id]);
      await db.query('update public.elderly_profiles set archived_at=null where id=$1',[second.id]);
      assert.equal((await rpc('select archived_at from public.elderly_profiles where id=$1',[second.id])).archived_at,null);
      await db.query("update public.care_arrangement_reports set notes='沿用原本回報更正' where id=$1",[fixture.report.id]);
      assert.equal((await rpc('select version from public.care_arrangement_reports where id=$1',[fixture.report.id])).version,2);
    });
    await t.test('invitation acceptance, multi-family membership and last-admin protection', async () => {
      member = await rpc("select * from public.invite_care_family_member($1,$2,'member')", [familyId, ids.member]);
      caregiver = await rpc("select * from public.invite_care_family_member($1,$2,'caregiver')", [familyId, ids.caregiver]);
      caregiver2 = await rpc("select * from public.invite_care_family_member($1,$2,'caregiver')", [familyId, ids.caregiver2]);
      const ownerMember = await rpc('select id from public.care_family_members where family_id=$1 and user_id=$2', [familyId, ids.admin]);
      await assert.rejects(db.query('select public.revoke_care_family_member($1)', [ownerMember.id]));
      await as(ids.member);
      assert.equal((await db.query('select * from public.care_families')).rows.length, 0);
      await assert.rejects(db.query('select public.respond_care_invitation($1,true)', [caregiver.id]));
      await db.query('select public.respond_care_invitation($1,true)', [member.id]);
      await rpc("select public.create_care_family('成員自己的家庭')");
      assert.equal((await db.query('select * from public.care_families')).rows.length, 2);
      await as(ids.caregiver); await db.query('select public.respond_care_invitation($1,true)', [caregiver.id]);
      await as(ids.caregiver2); await db.query('select public.respond_care_invitation($1,true)', [caregiver2.id]);
    });
    await t.test('members need explicit elder grants and cannot self-promote or write care records', async () => {
      await as(ids.member);
      assert.equal((await db.query('select * from public.elderly_profiles')).rows.length, 0);
      await assert.rejects(db.query("update public.care_family_members set role='admin' where id=$1", [member.id]));
      await assert.rejects(db.query('select public.set_care_elder_access($1,$2,true)', [legacy.id, member.id]));
      await as(ids.admin); await db.query('select public.set_care_elder_access($1,$2,true)', [legacy.id, member.id]);
      await as(ids.member);
      assert.equal((await db.query('select * from public.elderly_profiles')).rows.length, 1);
      assert.equal((await db.query('select * from public.care_daily_records')).rows.length, 1);
      assert.equal((await db.query("update public.elderly_profiles set name='非法' returning id")).rows.length, 0);
      await assert.rejects(db.query("insert into public.care_daily_records(elderly_profile_id,notes) values ($1,'非法')", [legacy.id]));
    });
    await t.test('caregivers receive only assigned profile projections and edit only their own observations', async () => {
      await as(ids.admin);
      for (const m of [caregiver, caregiver2]) await db.query('select public.set_care_elder_access($1,$2,true)', [legacy.id, m.id]);
      await as(ids.caregiver);
      assert.equal((await db.query('select * from public.elderly_profiles')).rows.length, 0);
      const cards = (await db.query('select * from public.list_care_elders()')).rows;
      assert.equal(cards.length, 1); assert.equal(cards[0].id, legacy.id);
      assert.equal(cards[0].allergy_status,legacy.allergy_status);
      assert.equal(cards[0].medication_allergy_confirmed,legacy.medication_allergy_confirmed);
      assert.ok(!Object.hasOwn(cards[0], 'medical_conditions')); assert.ok(!Object.hasOwn(cards[0], 'emergency_phone'));
      sharedRecord = await rpc("insert into public.care_daily_records(elderly_profile_id,notes,created_by,user_id,category,structured_data) values ($1,'看護自己的紀錄',$2,$2,'water','{\"ml\":200}') returning *", [legacy.id, ids.outsider]);
      assert.equal(sharedRecord.user_id, ids.admin); assert.equal(sharedRecord.created_by, ids.caregiver);
      const changed = await rpc("update public.care_daily_records set notes='更正自己的紀錄' where id=$1 returning *", [sharedRecord.id]);
      assert.equal(changed.version, 2);
      assert.equal((await db.query("update public.care_daily_records set notes='不能改他人' where id=$1 returning id", [record.id])).rows.length, 0);
      await assert.rejects(db.query("insert into public.care_daily_records(elderly_profile_id,notes) values ($1,'未指派')", [second.id]));
      await as(ids.caregiver2);
      assert.equal((await db.query("update public.care_daily_records set notes='不能改同事' where id=$1 returning id", [sharedRecord.id])).rows.length, 0);
    });
    await t.test('cross-family IDs, forbidden grants, spoofed identities and anonymous calls fail closed', async () => {
      await as(ids.outsider);
      outsiderFamily = await rpc("select (public.create_care_family('外部測試家庭')).id");
      assert.equal((await db.query('select * from public.list_care_elders(null,$1)', [legacy.id])).rows.length, 0);
      await assert.rejects(db.query("insert into public.elderly_profiles(name,family_id) values ('跨家庭',$1)", [familyId]));
      await assert.rejects(db.query("select public.invite_care_family_member($1,$2,'admin')", [familyId, ids.outsider]));
      await as(ids.admin);
      await assert.rejects(db.query('select public.set_care_elder_access($1,$2,true)', [legacy.id, (await rpc('select id from public.care_family_members where family_id=$1', [outsiderFamily.id]))?.id || ids.outsider]));
      await assert.rejects(db.query('update public.elderly_profiles set family_id=$1 where id=$2', [outsiderFamily.id, legacy.id]));
      await assert.rejects(db.query("update public.care_daily_records set created_by=$1 where id=$2", [ids.outsider, sharedRecord.id]));
      await db.exec('set role anon');
      await assert.rejects(db.query('select * from public.care_families'));
      await assert.rejects(db.query("select public.create_care_family('anonymous')"));
      await db.exec('set role authenticated');
    });
    await t.test('revocation takes effect with the same JWT identity and re-inviting does not revive grants', async () => {
      await as(ids.admin); await db.query('select public.revoke_care_family_member($1)', [caregiver.id]);
      await as(ids.caregiver);
      assert.equal((await db.query('select * from public.list_care_elders()')).rows.length, 0);
      assert.equal((await db.query('select * from public.care_daily_records')).rows.length, 0);
      await assert.rejects(db.query("insert into public.care_daily_records(elderly_profile_id,notes) values ($1,'撤銷後')", [legacy.id]));
      await as(ids.admin); await db.query("select public.invite_care_family_member($1,$2,'caregiver')", [familyId, ids.caregiver]);
      await as(ids.caregiver); await db.query('select public.respond_care_invitation($1,true)', [caregiver.id]);
      assert.equal((await db.query('select * from public.list_care_elders()')).rows.length, 0);
      await as(ids.admin); await db.query('select public.set_care_elder_access($1,$2,true)', [legacy.id, caregiver.id]);
      await db.query('select public.set_care_elder_access($1,$2,false)', [legacy.id, member.id]);
      await as(ids.member); assert.equal((await db.query('select * from public.care_daily_records')).rows.length, 0);
    });
    await t.test('health/medication schemas validate compound values, scope records and preserve an immutable audit trail', async () => {
      await as(ids.admin);
      const med = await rpc("insert into public.care_medications(elderly_profile_id,name) values ($1,'合成用藥資料') returning *", [legacy.id]);
      await db.query("insert into public.care_medication_schedules(medication_id,elderly_profile_id,scheduled_time,recurrence_rule,start_date) values ($1,$2,'08:00','{\"frequency\":\"weekly\",\"days\":[1,3]}',current_date)", [med.id, legacy.id]);
      for (const rule of [{frequency:'weekly',days:[7]}, {frequency:'weekly',days:[1,1]}, {frequency:'weekly',days:'bad'}, {}, null]) {
        await assert.rejects(db.query("insert into public.care_medication_schedules(medication_id,elderly_profile_id,scheduled_time,recurrence_rule,start_date) values ($1,$2,'08:00',$3,current_date)", [med.id, legacy.id, JSON.stringify(rule)]));
      }
      await as(ids.caregiver);
      const measurement = await rpc("insert into public.care_health_measurements(elderly_profile_id,measurement_type,value,unit,measured_at) values ($1,'blood_pressure','{\"systolic\":120,\"diastolic\":80}','mmHg',now()) returning *", [legacy.id]);
      await assert.rejects(db.query("insert into public.care_medications(elderly_profile_id,name) values ($1,'不能修改處方')", [legacy.id]));
      for (const value of [{systolic:120}, {systolic:'120',diastolic:80}, {systolic:120,diastolic:80,extra:1}]) await assert.rejects(db.query("insert into public.care_health_measurements(elderly_profile_id,measurement_type,value,unit,measured_at) values ($1,'blood_pressure',$2,'mmHg',now())", [legacy.id, JSON.stringify(value)]));
      await db.query('update public.care_health_measurements set archived_at=now() where id=$1', [measurement.id]);
      await assert.rejects(db.query('delete from public.care_health_measurements where id=$1', [measurement.id]));
      await assert.rejects(db.query("insert into public.care_daily_summaries(elderly_profile_id,summary_date) values ($1,current_date)", [legacy.id]));
      assert.equal((await db.query('select * from public.care_audit_events')).rows.length, 0);
      await as(ids.admin);
      const history = (await db.query("select * from public.care_audit_events where resource_id=$1 order by occurred_at", [measurement.id])).rows;
      assert.equal(history.length, 2); assert.equal(history[1].actor_user_id, ids.caregiver);
      assert.equal(history[1].before_data.archived_at, null); assert.ok(history[1].after_data.archived_at);
      await assert.rejects(db.query('update public.care_audit_events set actor_user_id=$1', [ids.outsider]));
      await assert.rejects(db.query('delete from public.care_audit_events'));
    });
    await t.test('new-user legacy creation, private account details and summary/notification read scopes work', async () => {
      await as(ids.caregiver2);
      const privateProfile=await rpc("insert into public.elderly_profiles(name) values ('看護自己的照護對象') returning *");
      assert.notEqual(privateProfile.family_id,familyId);
      await db.query("insert into public.care_user_profiles(id,name,phone,preferred_language) values ($1,'合成帳號','test-only','id')",[ids.caregiver2]);
      await as(ids.admin); assert.equal((await db.query('select * from public.care_user_profiles')).rows.length,0);
      await assert.rejects(db.query("insert into public.care_user_profiles(id) values ($1)",[ids.caregiver]));
      await db.exec('reset role');
      await db.query("insert into public.care_daily_summaries(elderly_profile_id,summary_date,summary_content,generated_at,model_version,status) values ($1,current_date,'合成測試摘要',now(),'test-only','ready')",[legacy.id]);
      await db.query("insert into public.care_notifications(user_id,elderly_profile_id,notification_type,title) values ($1,$2,'care_update','合成測試通知')",[ids.caregiver,legacy.id]);
      await db.exec('set role authenticated');
      await as(ids.caregiver);
      assert.equal((await db.query('select * from public.care_daily_summaries')).rows.length,0);
      assert.equal((await db.query('select * from public.care_notifications')).rows.length,1);
      await db.query('update public.care_notifications set read_at=now()');
      await assert.rejects(db.query("update public.care_notifications set title='不能改通知'"));
      await as(ids.admin); assert.equal((await db.query('select * from public.care_notifications')).rows.length,0);
      await db.query('select public.set_care_elder_access($1,$2,true)',[legacy.id,member.id]);
      await as(ids.member); assert.equal((await db.query('select * from public.care_daily_summaries')).rows.length,1);
      await as(ids.admin); await db.query('select public.set_care_elder_access($1,$2,false)',[legacy.id,member.id]);
      await as(ids.member); assert.equal((await db.query('select * from public.care_daily_summaries')).rows.length,0);
      await as(ids.admin);
      await db.query('select public.set_care_elder_access($1,$2,false)',[legacy.id,caregiver.id]);
      await as(ids.caregiver);
      assert.equal((await db.query('select * from public.care_daily_summaries')).rows.length,0);
      assert.equal((await db.query('select * from public.care_notifications')).rows.length,0);
      assert.equal((await db.query('select * from public.care_health_measurements')).rows.length,0);
    });
    await t.test('revoked original owners cannot bypass family RLS through legacy UI tables or self-creation', async () => {
      await as(ids.admin);
      const secondAdmin=await rpc("select * from public.invite_care_family_member($1,$2,'admin')",[familyId,ids.outsider]);
      await as(ids.outsider); await db.query('select public.respond_care_invitation($1,true)',[secondAdmin.id]);
      const originalAdmin=await rpc('select id from public.care_family_members where family_id=$1 and user_id=$2',[familyId,ids.admin]);
      await db.query('select public.revoke_care_family_member($1)',[originalAdmin.id]);
      await as(ids.admin);
      assert.equal((await db.query('select id from public.elderly_profiles where id=$1',[legacy.id])).rows.length,0);
      assert.equal((await db.query('select * from public.care_team_members where elderly_profile_id=$1',[legacy.id])).rows.length,0);
      assert.equal((await db.query('select * from public.care_arrangements where elderly_profile_id=$1',[legacy.id])).rows.length,0);
      assert.equal((await db.query('select * from public.care_arrangement_reports where elderly_profile_id=$1',[legacy.id])).rows.length,0);
      await assert.rejects(db.query("insert into public.elderly_profiles(name) values ('不能重新啟用已撤銷管理員')"));
      await as(ids.outsider);
      assert.equal((await rpc('select status from public.care_family_members where id=$1',[originalAdmin.id])).status,'revoked');
      assert.equal((await rpc('select care_notes from public.elderly_profiles where id=$1',[legacy.id])).care_notes,legacy.care_notes);
    });
  } finally { await db.close(); }
});
