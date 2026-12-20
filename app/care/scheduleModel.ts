import { arrangementOccursOn, validateArrangement, validCareDate, type ArrangementInput, type ArrangementReport, type CareArrangement } from "./arrangements.ts";
import { localTimestamp, shiftDay, taipeiDay } from "./part2Model.ts";
export const scheduleTypes={medication:"用藥安排",appointment:"回診預約",rehabilitation:"復健活動",measurement:"健康量測",daily_care:"日常照護",family_activity:"家庭活動",other:"其他行程"} as const;
export type ScheduleType=keyof typeof scheduleTypes;
export const scheduleCategories:Record<ScheduleType,ArrangementInput["category"]>={medication:"medication",appointment:"appointment",rehabilitation:"activity",measurement:"health",daily_care:"general",family_activity:"activity",other:"general"};
export const detailFields:Record<ScheduleType,{key:string;label:string;required?:boolean}[]>={
 medication:[{key:"medication_name",label:"藥物名稱",required:true},{key:"dosage",label:"服藥劑量",required:true},{key:"route",label:"服藥方式（選填）"}],
 appointment:[{key:"hospital",label:"醫院",required:true},{key:"department",label:"科別",required:true},{key:"doctor",label:"醫師（選填）"},{key:"location",label:"地點（選填）"}],
 rehabilitation:[{key:"location",label:"地點（選填）"}],measurement:[{key:"measurement",label:"量測項目",required:true}],daily_care:[],family_activity:[{key:"location",label:"地點（選填）"}],other:[{key:"location",label:"地點（選填）"}],
};
export type ScheduleInput=ArrangementInput&{schedule_type:ScheduleType;end_time:string|null;time_zone:"Asia/Taipei";details:Record<string,string>;reminder_settings:{enabled:boolean;minutes_before:number};assigned_members:string[]};
export type ScheduleRule=ScheduleInput&{is_active:boolean};
export type ScheduleVersion={version:number;effective_day:string;rule:ScheduleRule};
export type CareSchedule=CareArrangement&Partial<ScheduleInput>&{created_by?:string;updated_at?:string;version?:number;family_id?:string;versions?:ScheduleVersion[]};
export type ScheduleAssignee={user_id:string;name:string};
export type ScheduleOccurrence={key:string;schedule_id:string;day:string;rule:ScheduleRule;version:number;created_by:string};
export type ScheduleReport=ArrangementReport&{actual_time?:string|null;updated_at?:string};
export const supportsOvernight=(type:ScheduleType)=>type==="appointment"||type==="family_activity"||type==="other";
export const scheduleFilters={all:"全部安排",pending:"待回報",completed:"已回報完成",not_done:"已回報未執行",mine:"指派給我",medication:"用藥安排"} as const;
export type ScheduleFilter=keyof typeof scheduleFilters;
export function filterScheduleDay(items:ScheduleOccurrence[],reports:ScheduleReport[],day:string,filter:ScheduleFilter,userId?:string) {
 const dayItems=items.filter(item=>item.day===day);
 if(filter==="all")return dayItems;
 if(filter==="mine")return userId?dayItems.filter(item=>item.rule.assigned_members.includes(userId)):[];
 if(filter==="medication")return dayItems.filter(item=>item.rule.schedule_type==="medication");
 if(filter==="pending")return summarizeCareDay(dayItems,reports,day).pending;
 const results=new Set(reports.filter(report=>report.scheduled_date===day&&report.status===filter).map(report=>report.arrangement_id));
 return dayItems.filter(item=>item.rule.requires_confirmation&&results.has(item.schedule_id));
}
export function summarizeCareDay(items:ScheduleOccurrence[],reports:ScheduleReport[],day:string) {
 const reportBySchedule=new Map(reports.filter(report=>report.scheduled_date===day).map(report=>[report.arrangement_id,report]));
 const pending:ScheduleOccurrence[]=[];
 let completed=0,notDone=0;
 let latest:ScheduleReport|undefined;
 for(const item of items){
  if(item.day!==day||!item.rule.requires_confirmation)continue;
  const report=reportBySchedule.get(item.schedule_id);
  if(report?.status==="completed")completed++;
  else if(report?.status==="not_done")notDone++;
  else pending.push(item);
  if(report&&(!latest||Date.parse(report.updated_at||report.reported_at)>Date.parse(latest.updated_at||latest.reported_at)))latest=report;
 }
 return {pending,completed,notDone,latest};
}
export function isValidActualTime(value:string,day:string,now=new Date()) {
 return validCareDate(day)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value)&&Date.parse(`${day}T${value}:00+08:00`)<=now.getTime();
}
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function normalizeSchedule(row:CareSchedule):ScheduleRule {
 const kind=row.schedule_type || (row.category==="medication"?"medication":row.category==="appointment"?"appointment":row.category==="health"?"measurement":"daily_care");
 return {title:row.title,description:row.description,category:row.category,scheduled_time:row.scheduled_time?.slice(0,5)||null,recurrence_type:row.recurrence_type,recurrence_days:row.recurrence_days,scheduled_date:row.scheduled_date,effective_from:row.effective_from,effective_until:row.effective_until,requires_confirmation:row.requires_confirmation,is_active:row.is_active,schedule_type:kind,end_time:row.end_time?.slice(0,5)||null,time_zone:row.time_zone||"Asia/Taipei",details:row.details||{},reminder_settings:row.reminder_settings||{enabled:false,minutes_before:0},assigned_members:row.assigned_members||[]};
}
export function validateSchedule(input:ScheduleInput) {
 const problem=validateArrangement(input);if(problem)return problem;
 if(!Object.hasOwn(scheduleTypes,input.schedule_type)||input.time_zone!=="Asia/Taipei")return "請選擇有效類型與台灣時區。";
 if(input.category!==scheduleCategories[input.schedule_type])return "安排類型不一致。";
 if(!input.details||typeof input.details!=="object"||Array.isArray(input.details))return "請確認活動專屬資訊。";
 const overnight=input.details.end_next_day==="true"&&supportsOvernight(input.schedule_type);
 if(Object.hasOwn(input.details,"end_next_day")&&(!overnight||!input.end_time||!input.scheduled_time))return "跨日行程請填寫開始及隔天的結束時間。";
 if(input.end_time!==null){
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.end_time)||!input.scheduled_time)return "請填寫有效的開始和結束時間。";
  const start=Date.parse(`${input.effective_from}T${input.scheduled_time}:00+08:00`);
  const end=Date.parse(`${overnight?shiftDay(input.effective_from,1):input.effective_from}T${input.end_time}:00+08:00`);
  if(!Number.isFinite(end)||end<=start)return "結束須晚於開始；若在隔天結束，請勾選「隔天結束」。";
 }
 const fields=detailFields[input.schedule_type];
 if(Object.entries(input.details).some(([key,value])=>!(key==="end_next_day"&&overnight||fields.some(f=>f.key===key))||typeof value!=="string"||value.length>300)||fields.some(f=>f.required&&!input.details[f.key]?.trim()))return "請填寫此類型的必要資訊，單欄限300字。";
 if(["medication","appointment","family_activity"].includes(input.schedule_type)&&!input.scheduled_time)return "請填寫安排時間。";
 const reminders=input.reminder_settings;
 if(!reminders||typeof reminders.enabled!=="boolean"||!Number.isInteger(reminders.minutes_before)||![0,5,10,15,30,60].includes(reminders.minutes_before)||Object.keys(reminders).some(k=>!["enabled","minutes_before"].includes(k))||reminders.enabled&&!input.scheduled_time)return "請確認 App 內提醒時間。";
 if(!Array.isArray(input.assigned_members)||input.assigned_members.length>20||input.assigned_members.some(id=>!uuid.test(id))||new Set(input.assigned_members).size!==input.assigned_members.length)return "請選擇有效的負責成員。";
 return null;
}
export function schedulePayload(input:ScheduleInput):ScheduleInput {
 return {title:input.title.trim(),description:input.description,category:input.category,scheduled_time:input.scheduled_time,recurrence_type:input.recurrence_type,recurrence_days:[...input.recurrence_days].sort(),scheduled_date:input.scheduled_date,effective_from:input.effective_from,effective_until:input.effective_until,requires_confirmation:input.requires_confirmation,schedule_type:input.schedule_type,end_time:input.end_time,time_zone:input.time_zone,details:{...input.details},reminder_settings:{...input.reminder_settings},assigned_members:[...input.assigned_members].sort()};
}
export function ruleOn(row:CareSchedule,day:string):{rule:ScheduleRule;version:number}|null {
 if(!validCareDate(day))return null;
 if(!row.versions?.length)return {rule:normalizeSchedule(row),version:row.version||1};
 const selected=[...row.versions].filter(v=>v.effective_day<=day).sort((a,b)=>b.effective_day.localeCompare(a.effective_day)||b.version-a.version)[0];
 return selected?{rule:selected.rule,version:selected.version}:null;
}
export function scheduleOccurrences(rows:CareSchedule[],day:string):ScheduleOccurrence[] {
 return rows.flatMap(row=>{const selected=ruleOn(row,day);return selected&&arrangementOccursOn({...row,...selected.rule},day)?[{key:`${row.id}:${day}`,schedule_id:row.id,day,rule:selected.rule,version:selected.version,created_by:row.created_by||row.user_id}]:[];}).sort((a,b)=>(a.rule.scheduled_time||"99:99").localeCompare(b.rule.scheduled_time||"99:99")||a.rule.title.localeCompare(b.rule.title)||a.key.localeCompare(b.key));
}
/** Search each effective version separately. Daily and weekly rules need at most one week after the first eligible day. */
export function nextAppointment(rows:CareSchedule[],reports:ScheduleReport[],now=new Date()):ScheduleOccurrence|undefined {
 const timestamp=localTimestamp(now);
 const today=timestamp.slice(0,10);
 const time=timestamp.slice(11);
 const completedToday=new Set(reports.filter(row=>row.scheduled_date===today&&row.status==="completed").map(row=>row.arrangement_id));
 let next:ScheduleOccurrence|undefined;
 for(const row of rows){
  const versions=row.versions?.length
   ? [...row.versions].sort((a,b)=>a.effective_day.localeCompare(b.effective_day)||b.version-a.version).filter((entry,index,sorted)=>index===0||entry.effective_day!==sorted[index-1].effective_day)
   : [{effective_day:row.effective_from,version:row.version||1,rule:normalizeSchedule(row)}];
  for(const [index,entry] of versions.entries()){
   const {rule}=entry;
   if(!rule.is_active||rule.schedule_type!=="appointment")continue;
   const scheduledTime=rule.scheduled_time?.slice(0,5);
   const start=[today,entry.effective_day,rule.effective_from].sort().at(-1)!;
   const from=start===today&&(completedToday.has(row.id)||(scheduledTime&&scheduledTime<time))?shiftDay(today,1):start;
   const after=versions[index+1]?.effective_day;
   const candidates=rule.recurrence_type==="once"?[rule.scheduled_date]:Array.from({length:7},(_,offset)=>shiftDay(from,offset));
   for(const day of candidates){
    if(!day||day<from||after&&day>=after||!arrangementOccursOn({...row,...rule},day))continue;
    const key=`${day}T${scheduledTime||"99:99"}`;
    if(next&&key>=`${next.day}T${next.rule.scheduled_time?.slice(0,5)||"99:99"}`)break;
    next={key:`${row.id}:${day}`,schedule_id:row.id,day,rule,version:entry.version,created_by:row.created_by||row.user_id};
    break;
   }
  }
 }
 return next;
}
export function monthDays(month:string) {
 const first=`${month}-01`;if(!validCareDate(first))throw new Error("日期無效。");
 const start=shiftDay(first,-new Date(`${first}T12:00:00Z`).getUTCDay());
 return Array.from({length:42},(_,i)=>shiftDay(start,i));
}
export function moveMonth(month:string,delta:number) {
 const [y,m]=month.split("-").map(Number),index=y*12+m-1+delta;
 return `${Math.floor(index/12).toString().padStart(4,"0")}-${(index%12+1).toString().padStart(2,"0")}`;
}
export function reminderDue(item:ScheduleOccurrence,now=new Date()) {
 if(item.day!==taipeiDay(now)||!item.rule.reminder_settings.enabled||!item.rule.scheduled_time)return false;
 const start=Date.parse(`${item.day}T${item.rule.scheduled_time}:00+08:00`),difference=start-now.getTime();
 // A one-minute grace window lets the foreground timer show a start-time reminder.
 return difference>=-60000&&difference<=item.rule.reminder_settings.minutes_before*60000;
}
