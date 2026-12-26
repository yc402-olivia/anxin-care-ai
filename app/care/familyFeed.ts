import { dailyCareCategories } from "./dailyCare.ts";
import { eligibleMeasurements, localTimestamp, recordGroups, taipeiDay, type AppRecord, type Measurement, type RecordGroup } from "./part2Model.ts";
import { reportOwner } from "./careOwnership.ts";
import { careHref } from "./careRoute.ts";
import type { ScheduleReport } from "./scheduleModel.ts";
import type { CareAppService } from "./part2Service.ts";

export const filters = {all:"全部",food:"飲食",medication:"用藥",sleep:"睡眠",activity:"活動",health:"健康",other:"其他"};
export type Filter=keyof typeof filters;
export type Activity={
  key:string; category:Exclude<Filter,"all">; label:string; text:string;
  time:string; timestamp:number; updated:string; author:string; href:string;
  measurement?:Measurement; report?:ScheduleReport; note?:AppRecord;
};
function classify(value:string):Activity["category"]{
  if(["meals","meal","water"].includes(value))return "food";
  if(["sleep","medication","activity"].includes(value))return value as Activity["category"];
  if(["health","incident","discomfort","vital_sign"].includes(value))return "health";
  return "other";
}
export async function readNotes(service:CareAppService,profile:string,day:string){
  const groups=Object.keys(recordGroups) as RecordGroup[];
  const pages=await Promise.all(groups.map(async group=>{
    const rows:AppRecord[]=[];
    for(let offset=0;offset<=10000;offset+=20){
      const page=await service.records(profile,day,group,offset);
      rows.push(...page);
      if(page.length<20)return rows;
    }
    throw new Error("這一天的紀錄過多，無法完整載入。");
  }));
  return pages.flat();
}
export function buildFeed(profile:string,day:string,notes:AppRecord[],reports:ScheduleReport[],readings:Measurement[]){
  const entries=new Map<string,Activity>();
  const clock=(iso:string)=>localTimestamp(new Date(iso)).slice(11);
  for(const note of notes){
    if(note.elderly_profile_id!==profile||note.record_date!==day)continue;
    const group=(Object.keys(recordGroups) as RecordGroup[]).find(k=>(recordGroups[k].categories as readonly string[]).includes(note.category));
    const key="note:"+note.id;
    entries.set(key,{key,category:classify(note.category),label:dailyCareCategories[note.category],text:note.notes,
      time:note.event_time?clock(note.event_time):"未記時",timestamp:note.event_time?Date.parse(note.event_time):0,
      updated:note.updated_at,author:note.created_by,note,href:careHref({view:"records",space:profile,group,date:day,item:note.id})});
  }
  for(const report of reports){
    if(report.elderly_profile_id!==profile||report.scheduled_date!==day)continue;
    const snapshot=report.arrangement_snapshot,owner=reportOwner(snapshot);
    const key="report:"+report.arrangement_id+":"+day;
    if((entries.get(key)?.report?.version||0)>=report.version)continue;
    const time=report.actual_time?.slice(0,5);
    entries.set(key,{key,category:owner==="medication"?"medication":classify(snapshot.category),
      label:report.status==="completed"?"已完成":report.status==="not_done"?"未執行":"稍後回報",
      text:snapshot.title+(report.notes?" · "+report.notes:""),time:time||clock(report.reported_at),
      timestamp:Date.parse(time?day+"T"+time+":00+08:00":report.reported_at),updated:report.updated_at||report.reported_at,
      author:report.reported_by,report,href:careHref({view:owner,space:profile,date:day,item:report.arrangement_id})});
  }
  for(const measurement of eligibleMeasurements(readings,profile)){
    if(taipeiDay(new Date(measurement.measured_at))!==day)continue;
    const key="health:"+measurement.id;
    entries.set(key,{key,category:"health",label:"健康量測",text:"",time:clock(measurement.measured_at),
      timestamp:Date.parse(measurement.measured_at),updated:measurement.updated_at,author:measurement.created_by,measurement,
      href:careHref({view:"health",space:profile,metric:measurement.measurement_type,item:measurement.id})});
  }
  return [...entries.values()].sort((a,b)=>b.timestamp-a.timestamp||Date.parse(b.updated)-Date.parse(a.updated));
}
