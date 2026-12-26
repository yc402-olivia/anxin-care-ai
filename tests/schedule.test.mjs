import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {scheduleTypes,scheduleCategories,validateSchedule,schedulePayload,normalizeSchedule,scheduleOccurrences,monthDays,moveMonth,reminderDue,isValidActualTime,nextAppointment,summarizeCareDay,filterScheduleDay} from '../app/care/scheduleModel.ts';
import {taipeiDay,shiftDay} from '../app/care/part2Model.ts';
import {part2DemoService} from './part2-demo-service.ts';
import {reviewFixture} from './review-fixture.ts';
import {familyDatabase,identities as ids} from './helpers/family-db.mjs';
import {handleCareRequest} from '../server/care/api.ts';
const today=taipeiDay(),user=ids.admin,mom='10000000-0000-0000-0000-000000000001',dad='10000000-0000-0000-0000-000000000002';
const input=(kind='daily_care',day=today)=>({title:'合成照護安排',description:'不是醫療指示',category:scheduleCategories[kind],scheduled_time:'15:00',end_time:null,recurrence_type:'daily',recurrence_days:[],scheduled_date:null,requires_confirmation:true,effective_from:day,effective_until:null,schedule_type:kind,time_zone:'Asia/Taipei',details:kind==='medication'?{medication_name:'合成藥名（非處方）',dosage:'原醫囑文字'}:kind==='appointment'?{hospital:'合成醫院',department:'合成科別'}:kind==='measurement'?{measurement:'合成量測'}:{},reminder_settings:{enabled:false,minutes_before:0},assigned_members:[]});
test('calendar validates an explicit overnight end as a complete Taipei timestamp, not an earlier same-day time',()=>{
 const event={...input('family_activity','2026-12-31'),scheduled_time:'23:30',end_time:'01:00',details:{end_next_day:'true'}};
 assert.equal(validateSchedule(event),null);
 assert.ok(validateSchedule({...event,details:{}}));
 assert.ok(validateSchedule({...event,end_time:null}));
 assert.ok(validateSchedule({...event,details:{end_next_day:'false'}}));
 const medication={...input('medication'),details:{medication_name:'合成用藥',dosage:'0.5 mg'}};
 assert.equal(validateSchedule(medication),null);
 assert.equal(schedulePayload(medication).details.dosage,'0.5 mg');
 assert.ok(validateSchedule({...medication,end_time:'01:00',details:{...medication.details,end_next_day:'true'}}));
});
test('seven schedule types validate dedicated fields, timezone, dates and real member IDs without guessing medical data',()=>{
 for(const kind of Object.keys(scheduleTypes))assert.equal(validateSchedule(input(kind)),null,kind);
 for(const change of [{time_zone:'UTC'},{end_time:'14:00'},{end_time:'24:00'},{schedule_type:'toString'},{category:'medication'},{details:{unknown:'x'}},{assigned_members:['free text']},{assigned_members:[ids.admin,ids.admin]},{reminder_settings:{enabled:true,minutes_before:9}},{scheduled_time:null,reminder_settings:{enabled:true,minutes_before:15}},{effective_from:'2026-02-30'}])assert.ok(validateSchedule({...input(),...change}),JSON.stringify(change));
 assert.ok(validateSchedule({...input('medication'),details:{medication_name:'不猜測藥名'}}));
 assert.ok(validateSchedule({...input('appointment'),details:{hospital:'合成醫院'}}));
 assert.equal(schedulePayload({...input(),title:'  名稱  ',created_by:'spoof'}).title,'名稱');
 assert.equal(schedulePayload({...input(),created_by:'spoof'}).created_by,undefined);
});
test('recurrence projections share stable instance keys and preserve historical rules after tomorrow edits',()=>{
 const base={...input(),id:'schedule',user_id:user,elderly_profile_id:mom,is_active:true,version:2};
 const row={...base,title:'修改後',versions:[{version:1,effective_day:today,rule:{...input(),is_active:true}},{version:2,effective_day:shiftDay(today,1),rule:{...input(),title:'修改後',is_active:false}}]};
 assert.equal(scheduleOccurrences([row],today)[0].rule.title,'合成照護安排');
 assert.equal(scheduleOccurrences([row],today)[0].key,`schedule:${today}`);
 assert.equal(scheduleOccurrences([row],shiftDay(today,1)).length,0);
 assert.equal(normalizeSchedule({...base,schedule_type:undefined,category:'meals'}).schedule_type,'daily_care');
 assert.equal(monthDays('2024-02').length,42);assert.ok(monthDays('2024-02').includes('2024-02-29'));
 assert.equal(moveMonth('2026-12',1),'2027-01');assert.equal(moveMonth('2026-01',-1),'2025-12');
 const reminder={...scheduleOccurrences([base],today)[0],rule:{...input(),reminder_settings:{enabled:true,minutes_before:15}}};
 assert.equal(reminderDue(reminder,new Date(`${today}T14:50:00+08:00`)),true);
 assert.equal(reminderDue(reminder,new Date(`${today}T15:10:00+08:00`)),false);
 assert.equal(reminderDue({...reminder,rule:{...reminder.rule,reminder_settings:{enabled:true,minutes_before:0}}},new Date(`${today}T15:00:30+08:00`)),true);
});
test('home counts only same-day results; deferred reports remain pending and corrections sort by update time',()=>{
 const rows=['complete','skipped','later','missing','reminder'].map(id=>({...input(),id,user_id:user,elderly_profile_id:mom,is_active:true,requires_confirmation:id!=='reminder'}));
 const occurrences=scheduleOccurrences(rows,today),tomorrow=shiftDay(today,1);
 const make=(arrangement_id,status,reported_at,scheduled_date=today,updated_at=undefined)=>({arrangement_id,status,reported_at,scheduled_date,updated_at});
 const latest=make('skipped','not_done',`${today}T08:30:00+08:00`,today,`${today}T11:00:00+08:00`);
 const reports=[make('complete','completed',`${today}T09:00:00+08:00`),latest,make('later','pending_later',`${today}T10:00:00+08:00`),make('missing','completed',`${tomorrow}T10:00:00+08:00`,tomorrow),make('reminder','completed',`${today}T11:30:00+08:00`)];
 const result=summarizeCareDay([...occurrences,...scheduleOccurrences(rows,tomorrow)],reports,today);
 assert.deepEqual(result.pending.map(p=>p.schedule_id).sort(),['later','missing']);
 assert.equal(result.completed,1);assert.equal(result.notDone,1);assert.equal(result.latest,latest);
 assert.deepEqual(summarizeCareDay([],reports,today),{pending:[],completed:0,notDone:0,latest:undefined});
});
test('preview schedule read failure can retry against the unchanged fixture',async()=>{
 const stores=reviewFixture();let fail=true;
 const service=part2DemoService(stores,user,()=>assert.fail('read must not write'),()=>false,()=>fail);
 await assert.rejects(service.schedules(mom),/無法讀取照護安排/);
 fail=false;assert.ok(Array.isArray(await service.schedules(mom)));
});
test('schedule filters preserve chronology and compare reports and assignments only for the selected date',()=>{
 const make=(id,time,patch={})=>({...input(),id,user_id:ids.admin,elderly_profile_id:mom,is_active:true,scheduled_time:time,...patch});
 const rows=[
  make('deferred','09:00',{assigned_members:[user]}),make('medication','08:00',{...input('medication'),scheduled_time:'08:00',assigned_members:[ids.caregiver]}),
  make('completed','10:00',{assigned_members:[user]}),make('skipped','12:00'),make('reminder','14:00',{requires_confirmation:false}),
 ];
 const tomorrow=shiftDay(today,1);
 const occurrences=[...scheduleOccurrences(rows,today),...scheduleOccurrences(rows,tomorrow)];
 const reports=[{arrangement_id:'deferred',scheduled_date:today,status:'pending_later'},{arrangement_id:'medication',scheduled_date:tomorrow,status:'completed'},{arrangement_id:'completed',scheduled_date:today,status:'completed'},{arrangement_id:'skipped',scheduled_date:today,status:'not_done'},{arrangement_id:'reminder',scheduled_date:today,status:'completed'}];
 const find=(filter,id)=>filterScheduleDay(occurrences,reports,today,filter,id).map(item=>item.schedule_id);
 assert.deepEqual(find('all'),['medication','deferred','completed','skipped','reminder']);
 assert.deepEqual(find('pending'),['medication','deferred']);
 assert.deepEqual(find('completed'),['completed']);assert.deepEqual(find('not_done'),['skipped']);
 assert.deepEqual(find('mine',user),['deferred','completed']);assert.deepEqual(find('mine',undefined),[]);
 assert.deepEqual(find('medication'),['medication']);
});
test('demo schedule and calendar read one store; both roles create once, failures are atomic and reports stay separate',async()=>{
 const stores=reviewFixture(),legacy=structuredClone(stores.care_arrangements);let fail=false,writes=0;
 const service=part2DemoService(stores,user,()=>writes++,()=>fail);
 const id=crypto.randomUUID(),created=await service.saveSchedule(dad,input(),id);
 assert.equal(created.created_by,user);assert.equal((await service.context(dad)).role,'caregiver');
 await service.saveSchedule(dad,input(),id);assert.equal(stores.care_arrangements.filter(r=>r.id===id).length,1);
 const first=scheduleOccurrences(await service.schedules(dad),today).find(r=>r.schedule_id===id);assert.ok(first);
 const reportId=crypto.randomUUID(),recordCount=stores.care_daily_records.length;
 const report=await service.saveScheduleReport(dad,id,today,reportId,'completed','合成實際回報');
 await service.saveScheduleReport(dad,id,today,reportId,'completed','合成實際回報');
 assert.equal(stores.care_arrangement_reports.filter(r=>r.id===reportId).length,1);assert.equal(stores.care_daily_records.length,recordCount);
 await service.saveSchedule(dad,{...input(),title:'明日新規則'},id,1,false);
 assert.equal(scheduleOccurrences(await service.schedules(dad),today).find(r=>r.schedule_id===id).rule.title,'合成照護安排');
 assert.equal(scheduleOccurrences(await service.schedules(dad),shiftDay(today,1)).some(r=>r.schedule_id===id),false);
 assert.deepEqual((await service.scheduleReports(dad,today,today))[0].arrangement_snapshot,report.arrangement_snapshot);
 const before=structuredClone(stores);fail=true;await assert.rejects(service.saveSchedule(dad,input(),crypto.randomUUID()));assert.deepEqual(stores,before);fail=false;
 await assert.rejects(service.saveSchedule(dad,{...input(),assigned_members:[ids.outsider]},crypto.randomUUID()));
 for(const old of legacy)assert.deepEqual(stores.care_arrangements.find(r=>r.id===old.id),old);
 assert.ok(writes>=3);assert.equal((await service.schedules(mom)).some(r=>r.id===id),false);
});
test('unified schedule migration preserves legacy data, supports assigned caregivers, prevents IDOR and keeps immutable history',async()=>{
 const f=await familyDatabase(),{db,legacy,arrangement,report,familyId,as}=f;
 const one=async(sql,params=[])=>(await db.query(sql,params)).rows[0];
 const save=async(id,rule,version=null,active=true)=>(await one('select public.save_care_schedule($1,$2,$3,$4,$5) data',[legacy.id,id,rule,version,active])).data;
 try{
  const old=await one('select * from public.care_arrangements where id=$1',[arrangement.id]);assert.equal(old.title,arrangement.title);assert.deepEqual(old.updated_at,arrangement.updated_at);assert.equal(old.created_by,ids.admin);
  assert.deepEqual((await one('select arrangement_snapshot from public.care_arrangement_reports where id=$1',[report.id])).arrangement_snapshot,report.arrangement_snapshot);
  await db.query("select public.invite_care_space_member($1,$2,'caregiver')",[legacy.id,ids.caregiver]);
  const member=await one('select id from public.care_family_members where family_id=$1 and user_id=$2',[familyId,ids.caregiver]);
  await as(ids.caregiver);await db.query('select public.respond_care_invitation($1,true)',[member.id]);
  await assert.rejects(save(crypto.randomUUID(),input()));
  await as(ids.admin);await db.query("select public.update_care_space_member($1,$2,'grant',null,true)",[legacy.id,member.id]);await as(ids.caregiver);
  const id=crypto.randomUUID(),rule={...input(),assigned_members:[ids.caregiver]},created=await save(id,rule);
  assert.equal(created.created_by,ids.caregiver);assert.equal(created.user_id,ids.admin);assert.equal(created.version,1);
  await save(id,rule);assert.equal((await db.query('select id from public.care_arrangements where id=$1',[id])).rows.length,1);
  await assert.rejects(save(crypto.randomUUID(),{...rule,assigned_members:[ids.outsider]}));
  const overnightId=crypto.randomUUID(),overnight={...input('family_activity'),scheduled_time:'23:30',end_time:'01:00',details:{end_next_day:'true'}};
  await assert.rejects(save(crypto.randomUUID(),{...overnight,details:{}}));
  assert.equal((await save(overnightId,overnight)).details.end_next_day,'true');
  const version=(await db.query('select * from public.list_care_schedules($1)',[legacy.id])).rows.find(row=>row.list_care_schedules.id===overnightId).list_care_schedules.versions[0];
  assert.equal(version.rule.details.end_next_day,'true');
  await assert.rejects(save(arrangement.id,rule,1));
  const rid=crypto.randomUUID(),saveReport=async(status,notes,version=null)=>(await one('select public.save_care_schedule_report($1,$2,$3,$4,$5,$6,$7) data',[legacy.id,id,today,rid,status,notes,version])).data;
  const actual=await saveReport('completed','合成回報');assert.equal(actual.reported_by,ids.caregiver);
  await saveReport('completed','合成回報');assert.equal((await db.query('select id from public.care_arrangement_reports where arrangement_id=$1',[id])).rows.length,1);
  const updated=await save(id,{...rule,title:'明日起改名'},1,false);assert.equal(updated.version,2);
  const projections=(await db.query('select * from public.list_care_schedules($1)',[legacy.id])).rows.map(r=>r.list_care_schedules);
  assert.equal(scheduleOccurrences(projections,today).find(r=>r.schedule_id===id).rule.title,rule.title);
  assert.equal(scheduleOccurrences(projections,shiftDay(today,1)).some(r=>r.schedule_id===id),false);
  const corrected=await saveReport('not_done','更正文字',1);assert.deepEqual(corrected.arrangement_snapshot,actual.arrangement_snapshot);assert.equal(corrected.reported_by,ids.caregiver);assert.equal(corrected.version,2);
  assert.equal((await db.query('select version from public.care_arrangement_report_revisions where report_id=$1',[rid])).rows.length,2);
  await assert.rejects(saveReport('completed','過期版本',1));
  await as(ids.outsider);await assert.rejects(db.query('select * from public.list_care_schedules($1)',[legacy.id]));await assert.rejects(db.query('select * from public.list_care_schedule_reports($1,$2,$2)',[legacy.id,today]));assert.deepEqual((await db.query('select * from public.care_arrangements')).rows,[]);
  await as(ids.admin);await db.query("select public.update_care_space_member($1,$2,'revoke')",[legacy.id,member.id]);await as(ids.caregiver);
  await assert.rejects(save(crypto.randomUUID(),input()));await assert.rejects(db.query('select * from public.list_care_schedules($1)',[legacy.id]));
  assert.deepEqual((await db.query('select * from public.care_arrangement_reports')).rows,[]);assert.deepEqual((await db.query('select * from public.care_schedule_versions')).rows,[]);
 }finally{await db.close();}
});
test('schedule API authenticates, validates future calendar ranges and rejects forged authors and invalid rules',async()=>{
 const backup=[process.env.SUPABASE_URL,process.env.SUPABASE_PUBLISHABLE_KEY];process.env.SUPABASE_URL='https://synthetic.invalid';process.env.SUPABASE_PUBLISHABLE_KEY='test';const calls=[];
 const id='12345678-1234-4234-8234-123456789012',deps={authenticate:async()=>({user:{id,email:null},accessToken:'test-only'}),fetch:async(url,options)=>{calls.push({url:new URL(url),options});return Response.json({id});}};
 const req=(method='GET',data,query='')=>new Request('https://local.test/api/care-arrangements'+query,{method,headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
 try{
  assert.equal((await handleCareRequest(req(),'care-arrangements',{...deps,authenticate:async()=>({response:Response.json({}, {status:401})})})).status,401);
  for(const data of [{id,elderly_profile_id:id,rule:input(),created_by:id},{id,elderly_profile_id:id,rule:{...input(),assigned_members:['unknown']}},{id,elderly_profile_id:id,rule:{...input(),time_zone:'UTC'}},{id,elderly_profile_id:id,rule:{...input(),role:'admin'}}])assert.equal((await handleCareRequest(req('POST',data),'care-arrangements',deps)).status,400);
  assert.equal(calls.length,0);
  assert.equal((await handleCareRequest(req('POST',{id,elderly_profile_id:id,rule:input()}),'care-arrangements',deps)).status,201);assert.equal(calls[0].url.pathname,'/rest/v1/rpc/save_care_schedule');assert.equal(JSON.parse(calls[0].options.body).p_rule.created_by,undefined);
  assert.equal((await handleCareRequest(req('GET',undefined,`?view=reports&elderly_profile_id=${id}&from=2027-01-01&until=2027-01-31`),'care-arrangements',deps)).status,200);
  assert.equal((await handleCareRequest(req('GET',undefined,`?view=reports&elderly_profile_id=${id}&from=2027-01-01&until=2027-12-31`),'care-arrangements',deps)).status,400);
 }finally{for(const [key,value] of [['SUPABASE_URL',backup[0]],['SUPABASE_PUBLISHABLE_KEY',backup[1]]]){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
test('schedule owners share a filtered form and stores; history reads the original occurrence reports',async()=>{
 const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8'),workspace=await read('app/care/CareWorkspace.tsx'),page=await read('app/care/CareSchedulePage.tsx');
 assert.match(workspace,/tab === "reminders" \|\| tab === "medication" \|\| tab === "calendar"/);assert.match(page,/<ScheduleForm[^>]*owner=\{editor==="new"\?mode:scheduleOwner\(normalizeSchedule\(editor\).schedule_type\)\} unified=\{unified\}/);assert.match(page,/service\.saveSchedule\(/);assert.doesNotMatch(page,/createArrangement|\.from\(|localStorage/);
 assert.match(await read('app/care/ScheduleReportRecords.tsx'),/service\.scheduleReports\(profile,day,day\)/);
 for(const path of ['app/care/DesktopNavigation.tsx','app/care/CareWorkspace.tsx','app/care/SpaceSettingsPage.tsx'])assert.doesNotMatch(await read(path),/用藥與提醒|照護提醒設定|行事曆（開發中）/);
});
test('next appointment crosses Taiwan dates and honors completion, expiry and paused versions',()=>{
 const now=new Date('2026-12-01T23:50:00+08:00');
 const once=(day,id)=>({...input('appointment',day),id,user_id:user,elderly_profile_id:mom,is_active:true,recurrence_type:'once',scheduled_date:day,effective_until:day,scheduled_time:'23:55'});
 const todayVisit=once('2026-12-01','today');
 const tomorrow=once('2026-12-02','tomorrow');
 const weekly={...input('appointment','2026-12-01'),id:'weekly',user_id:user,elderly_profile_id:mom,is_active:true,recurrence_type:'weekly',recurrence_days:[4]};
 const completed=[{arrangement_id:'today',scheduled_date:'2026-12-01',status:'completed'}];
 assert.equal(nextAppointment([weekly,tomorrow,todayVisit],[],now)?.key,'today:2026-12-01');
 assert.equal(nextAppointment([weekly,tomorrow,todayVisit],completed,now)?.key,'tomorrow:2026-12-02');
 assert.equal(nextAppointment([weekly],[],now)?.day,'2026-12-03');
 const paused={...tomorrow,versions:[{version:1,effective_day:'2026-12-01',rule:{...tomorrow}},{version:2,effective_day:'2026-12-02',rule:{...tomorrow,is_active:false}}]};
 assert.equal(nextAppointment([paused,once('2027-04-15','later')],[],now)?.day,'2027-04-15');
 assert.equal(nextAppointment([paused,once('2026-11-30','past')],[],now),undefined);
});

test('demo report retains a separate actual time and preserves it in correction history',async()=>{
 const stores=reviewFixture();
 const service=part2DemoService(stores,user,()=>{},()=>false);
 const id=crypto.randomUUID(),reportId=crypto.randomUUID();
 await service.saveSchedule(dad,input(),id);
 const saved=await service.saveScheduleReport(dad,id,today,reportId,'completed','',undefined,'00:00');
 assert.equal(saved.actual_time,'00:00');
 await service.saveScheduleReport(dad,id,today,reportId,'completed','',undefined,'00:00');
 const corrected=await service.saveScheduleReport(dad,id,today,reportId,'completed','',saved.version,null);
 assert.equal(corrected.actual_time,null);
 assert.equal(corrected.reported_at,saved.reported_at);
 assert.equal(stores.care_arrangement_report_revisions.at(-1).previous_actual_time,'00:00');
 assert.equal(isValidActualTime('12:01','2026-12-01',new Date('2026-12-01T12:00+08:00')),false);
 assert.equal(isValidActualTime('24:00','2026-12-01'),false);
});
