import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFeed,readNotes} from '../app/care/familyFeed.ts';
const day="2026-12-26", profile="space-a";
const note={id:"n",elderly_profile_id:profile,record_date:day,event_time:"2026-12-25T23:00:00Z",notes:"吃早餐",category:"meal"};
const report={elderly_profile_id:profile,scheduled_date:day,arrangement_id:"a",version:2,actual_time:"08:30",reported_at:day+"T09:30:00+08:00",status:"completed",arrangement_snapshot:{schedule_type:"medication",title:"測試安排"}};
test("timeline isolates recipients and days, deduplicates and retains the source link and actual time",()=>{
 const rows=buildFeed(profile,day,[note,note,{...note,id:"private",elderly_profile_id:"space-b"},{...note,id:"older",record_date:"2026-12-25"}],[report,{...report,version:1,status:"not_done"},{...report,arrangement_id:"b",elderly_profile_id:"space-b"}],[]);
 assert.deepEqual(rows.map(row=>[row.time,row.category]),[["08:30","medication"],["07:00","food"]]);
 assert.equal(rows[0].label,"已完成");
 assert.equal(rows[0].report.reported_at,report.reported_at);
 assert.match(rows[1].href,/item=n/);
 assert.deepEqual(buildFeed("other",day,[note],[report],[]),[]);
});
test("notes read all pages, distinguish empty data from a failed request",async()=>{
 let first;
 const result=await readNotes({records:async(p,d,group,offset)=>{
   first??=group;
   assert.equal(p,profile);assert.equal(d,day);
   return first===group?Array(offset===0?20:1).fill(note):[];
 }},profile,day);
 assert.equal(result.length,21);
 assert.deepEqual(await readNotes({records:async()=>[]},profile,day),[]);
 await assert.rejects(readNotes({records:async()=>{throw new Error("offline");}},profile,day),/offline/);
});
