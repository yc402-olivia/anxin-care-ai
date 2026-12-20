import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {shiftDay,taipeiDay,sevenDays,fromTaipeiInput,recordGroups,validateMeasurement,measurementSeries} from '../app/care/part2Model.ts';
import {part2DemoService} from './part2-demo-service.ts';
import {reviewFixture} from './review-fixture.ts';
import {familyDatabase,identities as ids} from './helpers/family-db.mjs';
import {handleCareRequest} from '../server/care/api.ts';
const user='00000000-0000-0000-0000-000000000001', profile='10000000-0000-0000-0000-000000000001';
test('record date groups cover legacy categories, Taiwan midnight and leap-day boundaries',()=>{
 assert.equal(taipeiDay(new Date('2026-11-11T16:00:00Z')),'2026-11-12');
 assert.equal(shiftDay('2024-03-01',-1),'2024-02-29');assert.equal(shiftDay('2026-01-01',-1),'2025-12-31');
 assert.equal(fromTaipeiInput('2026-11-12T08:30'),'2026-11-12T00:30:00.000Z');
 for(const input of ['2026-02-30T08:00','2026-11-12T24:30','bad'])assert.throws(()=>fromTaipeiInput(input));
 const categories=Object.values(recordGroups).flatMap(g=>g.categories);assert.equal(new Set(categories).size,categories.length);
 for(const category of ['general','meals','water','medication','sleep','discomfort','activity','incident','meal','toilet','vital_sign','other','emotion'])assert.ok(categories.includes(category));
});
test('measurement input validates numeric shape, time, units and integrity without clinical cutoffs',()=>{
 const now=new Date('2026-11-12T04:00:00Z');const sample={measurement_type:'blood_pressure',value:{systolic:128,diastolic:76},unit:'mmHg',measured_at:'2026-11-12T03:00:00Z'};
 assert.equal(validateMeasurement(sample,now),null);
 for(const changes of [{value:{systolic:76,diastolic:128}},{value:{systolic:128.5,diastolic:76}},{value:{systolic:1000,diastolic:900}},{value:{systolic:128,diastolic:76,diagnosis:'normal'}},{measured_at:'2026-02-30T03:00:00Z'},{measured_at:'2026-11-13T03:00:00Z'},{unit:'kg'},{value:{systolic:'128',diastolic:76}}])assert.ok(validateMeasurement({...sample,...changes},now));
 for(const [kind,unit,value] of [['pulse','bpm',72],['weight','kg',56.3],['oxygen_saturation','%',98]])assert.equal(validateMeasurement({...sample,measurement_type:kind,unit,value:{value}},now),null);
 assert.ok(validateMeasurement({...sample,measurement_type:'oxygen_saturation',unit:'%',value:{value:101}},now));
});
test('seven-day series preserve missing days, isolate metric and calculate all-reading averages',()=>{
 const end='2026-11-12';const row=(day,value,kind='blood_pressure')=>({id:crypto.randomUUID(),measurement_type:kind,unit:kind==='blood_pressure'?'mmHg':'kg',value,measured_at:`${day}T08:00:00+08:00`});
 const rows=[row('2026-11-06',{systolic:120,diastolic:70}),row('2026-11-06',{systolic:140,diastolic:80}),row('2026-11-12',{systolic:130,diastolic:75}),row('2026-11-05',{systolic:300,diastolic:100}),row('2026-11-12',{value:56},'weight')];
 const series=measurementSeries(rows,'blood_pressure',end);assert.equal(series.count,3);assert.equal(series.average,130);assert.equal(series.secondaryAverage,75);assert.equal(series.points[0].primary,130);assert.equal(series.points[1].primary,null);assert.deepEqual(series.days,sevenDays(end));assert.equal(measurementSeries([],'pulse',end).average,null);
});
test('review adapter persists scoped edits/history, models failure, blocks caregiver management and last-admin removal',async()=>{
 const stores=reviewFixture();let failed=false,writes=0;const service=part2DemoService(stores,user,()=>writes++,()=>failed);
 const mom=await service.context(profile), dad=await service.context('10000000-0000-0000-0000-000000000002');assert.equal(mom.can_manage,true);assert.equal(dad.can_manage,false);
 const id=crypto.randomUUID(), input={record_date:taipeiDay(),event_time:new Date().toISOString(),category:'emotion',notes:'合成測試心情原文',source:'manual'};
 const created=await service.saveRecord(profile,input,id);assert.equal(created.version,1);await service.saveRecord(profile,{...input,notes:'更正後原文'},id,1);assert.equal((await service.history(id)).length,2);assert.equal((await service.records(profile,taipeiDay(),'emotion'))[0].notes,'更正後原文');
 await assert.rejects(service.saveRecord(profile,input,id,1));failed=true;await assert.rejects(service.saveRecord(profile,input,crypto.randomUUID()));failed=false;
 await assert.rejects(service.members(dad.elderly_profile_id));await assert.rejects(service.invite(dad.elderly_profile_id,crypto.randomUUID(),'admin'));
 const self=(await service.members(profile)).find(m=>m.user_id===user);await assert.rejects(service.changeMember(profile,self.id,'revoke'));await assert.rejects(service.changeMember(profile,self.id,'role','caregiver'));
 const chart=measurementSeries(await service.measurements(profile,'blood_pressure'),'blood_pressure');assert.equal(chart.average,126);assert.equal(chart.secondaryAverage,78);assert.ok(writes>0);
});
test('new API boundaries reject missing authentication, spoofed authors/roles, invalid measurement and query injection',async()=>{
 const backup=[process.env.SUPABASE_URL,process.env.SUPABASE_PUBLISHABLE_KEY];process.env.SUPABASE_URL='https://synthetic.invalid';process.env.SUPABASE_PUBLISHABLE_KEY='synthetic-key';
 let called=0;const valid='12345678-1234-4234-8234-123456789012';const deps={authenticate:async()=>({user:{id:valid,email:null},accessToken:'synthetic-token'}),fetch:async()=>{called++;return Response.json([]);}};
 const request=(resource,method='GET',data,query='')=>new Request(`https://test.invalid/api/${resource}${query}`,{method,headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});
 try{
  for(const resource of ['health-measurements','space-members','record-history'])assert.equal((await handleCareRequest(request(resource),resource,{...deps,authenticate:async()=>({response:Response.json({}, {status:401})})})).status,401);
  for(const [resource,method,data,query] of [
   ['space-members','POST',{elderly_profile_id:valid,user_id:valid,role:'member'}],
   ['space-members','PATCH',{elderly_profile_id:valid,id:valid,action:'role',role:'admin',user_id:valid}],
   ['space-members','GET',undefined,`?elderly_profile_id=${valid}&context=false`],
   ['record-history','GET',undefined,'?id=bad.or.id'],
   ['health-measurements','POST',{id:valid,elderly_profile_id:valid,created_by:valid,measurement_type:'pulse',value:{value:72},unit:'bpm',measured_at:new Date().toISOString()}],
   ['health-measurements','POST',{id:valid,elderly_profile_id:valid,measurement_type:'pulse',value:{value:0},unit:'bpm',measured_at:new Date().toISOString()}],
   ['care-records','GET',undefined,`?elderly_profile_id=${valid}&group=other),or(id.eq.foo`],
  ])assert.equal((await handleCareRequest(request(resource,method,data,query||''),resource,deps)).status,400);
  assert.equal(called,0);
 }finally{for(const [i,key]of ['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY'].entries()){if(backup[i]===undefined)delete process.env[key];else process.env[key]=backup[i];}}
});
test('Part 2 migration enforces live membership, safe role changes, health isolation and revision history in PostgreSQL',async()=>{
 const fixture=await familyDatabase();const {db,as,legacy,familyId,record}=fixture;const one=async(sql,args=[])=> (await db.query(sql,args)).rows[0];
 try{
  const initial=await one('select public.care_space_context($1) c',[legacy.id]);assert.equal(initial.c.role,'admin');assert.equal(initial.c.can_manage,true);
  let members=(await db.query('select * from public.list_care_space_members($1)',[legacy.id])).rows;const admin=members.find(m=>m.user_id===ids.admin);
  await assert.rejects(db.query("select public.update_care_space_member($1,$2,'role','caregiver')",[legacy.id,admin.id]));
  await assert.rejects(db.query("select public.update_care_space_member($1,$2,'revoke')",[legacy.id,admin.id]));
  await db.query("select public.invite_care_space_member($1,$2,'caregiver')",[legacy.id,ids.caregiver]);
  const caregiver=await one('select id from public.care_family_members where family_id=$1 and user_id=$2',[familyId,ids.caregiver]);
  await as(ids.caregiver);await db.query('select public.respond_care_invitation($1,true)',[caregiver.id]);await assert.rejects(db.query('select public.care_space_context($1)',[legacy.id]));
  await as(ids.admin);await db.query("select public.update_care_space_member($1,$2,'grant',null,true)",[legacy.id,caregiver.id]);
  await as(ids.caregiver);assert.equal((await one('select public.care_space_context($1) c',[legacy.id])).c.can_manage,false);
  assert.equal((await db.query('select * from public.list_authorized_care_reminders($1)',[legacy.id])).rows.length,1);
  await assert.rejects(db.query('select * from public.list_care_space_members($1)',[legacy.id]));
  await assert.rejects(db.query("select public.update_care_space_member($1,$2,'role','admin')",[legacy.id,caregiver.id]));
  const measurement=await one("insert into public.care_health_measurements(elderly_profile_id,measurement_type,value,unit,measured_at) values($1,'blood_pressure','{\"systolic\":128,\"diastolic\":76}','mmHg',now()) returning *",[legacy.id]);assert.equal(measurement.created_by,ids.caregiver);
  await assert.rejects(db.query("insert into public.care_health_measurements(elderly_profile_id,measurement_type,value,unit,measured_at) values($1,'blood_pressure','{\"systolic\":50,\"diastolic\":90}','mmHg',now())",[legacy.id]));
  const own=await one("insert into public.care_daily_records(elderly_profile_id,category,notes) values($1,'emotion','情緒合成紀錄') returning *",[legacy.id]);await db.query("update public.care_daily_records set notes='保留歷史的更正' where id=$1",[own.id]);
  const history=(await db.query('select * from public.list_care_record_history($1)',[own.id])).rows;assert.equal(history.length,2);assert.ok(history.some(h=>h.before_data?.notes==='情緒合成紀錄'));
  await assert.rejects(db.query('select * from public.list_care_record_history($1)',[record.id]));
  await as(ids.outsider);await assert.rejects(db.query('select public.care_space_context($1)',[legacy.id]));assert.equal((await db.query('select * from public.care_health_measurements where id=$1',[measurement.id])).rows.length,0);
  await as(ids.admin);const second=(await one("select (public.create_care_family('獨立照護家庭')).id")).id;await db.query("select public.invite_care_family_member($1,$2,'admin')",[second,ids.caregiver]);await as(ids.caregiver);const secondMember=await one('select id from public.care_family_members where family_id=$1 and user_id=$2',[second,ids.caregiver]);await db.query('select public.respond_care_invitation($1,true)',[secondMember.id]);assert.equal((await one('select public.care_space_context($1) c',[legacy.id])).c.role,'caregiver');
  await as(ids.admin);await db.query("select public.update_care_space_member($1,$2,'revoke')",[legacy.id,caregiver.id]);await as(ids.caregiver);await assert.rejects(db.query('select public.care_space_context($1)',[legacy.id]));assert.equal((await db.query('select * from public.care_health_measurements')).rows.length,0);await assert.rejects(db.query('select * from public.list_care_record_history($1)',[own.id]));await assert.rejects(db.query('select * from public.list_authorized_care_reminders($1)',[legacy.id]));
  await as(ids.admin);assert.equal((await one('select notes from public.care_daily_records where id=$1',[record.id])).notes,record.notes);
 }finally{await db.close();}
});
test('voice UI is an explicit simulator without microphone access or fabricated live recognition',async()=>{
 const source=await readFile(new URL('../app/care/VoiceRecordPage.tsx',import.meta.url),'utf8');assert.match(source,/不會開啟麥克風/);assert.match(source,/固定示範/);assert.match(source,/mode==="demo"/);assert.doesNotMatch(source,/getUserMedia|MediaRecorder|SpeechRecognition|fetch\(|saveRecord\(/);assert.match(source,/前往照護紀錄確認草稿/);
 const review=await readFile(new URL('../app/care/VoiceDraftReview.tsx',import.meta.url),'utf8');assert.match(review,/!confirmed/);assert.match(review,/service\.saveRecord\(profile,draft.input,draft.id\)/);assert.match(review,/onChange\(remaining\)/);
});
