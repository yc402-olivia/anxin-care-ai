import { scheduleTypes, type ScheduleType } from "./scheduleModel.ts";

export type ScheduleOwner = "reminders" | "medication" | "calendar";
const owners:Record<ScheduleType,ScheduleOwner> = {
  medication:"medication",appointment:"calendar",family_activity:"calendar",other:"calendar",
  rehabilitation:"reminders",measurement:"reminders",daily_care:"reminders",
};
export const ownerLabels:Record<ScheduleOwner,string>={reminders:"照護計畫",medication:"用藥管理",calendar:"行事曆"};
export const newScheduleLabels:Record<ScheduleOwner,string>={reminders:"新增照護任務",medication:"新增用藥",calendar:"新增行程"};
export function scheduleOwner(type:ScheduleType):ScheduleOwner{return owners[type];}
export function mayManageSchedule(view:ScheduleOwner|"home",type:ScheduleType):boolean{return view===scheduleOwner(type);}
export function ownedScheduleTypes(view:ScheduleOwner){return (Object.keys(scheduleTypes) as ScheduleType[]).filter(type=>mayManageSchedule(view,type));}
export function reportOwner(snapshot:{category:string;schedule_type?:ScheduleType}):ScheduleOwner {
  if(snapshot.schedule_type&&Object.hasOwn(owners,snapshot.schedule_type))return scheduleOwner(snapshot.schedule_type);
  return snapshot.category==="medication"?"medication":snapshot.category==="appointment"?"calendar":"reminders";
}
