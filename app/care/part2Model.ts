import type { DailyCareInput } from "./dailyCare.ts";
import { inspectMeasurement, normalizeValue, type HealthDetails, type MeasurementInput, type Metric } from "./healthMetrics.ts";
export { metrics, validateMeasurement, type MeasurementInput, type Metric } from "./healthMetrics.ts";
export const recordGroups = {
  food: { label: "飲食紀錄", icon: "utensils", color: "food", categories: ["meals", "meal", "water"] },
  medication: { label: "用藥紀錄", icon: "pill", color: "medication", categories: ["medication"] },
  activity: { label: "活動與休息", icon: "walk", color: "activity", categories: ["activity", "sleep"] },
  body: { label: "身體狀況", icon: "heart", color: "body", categories: ["discomfort", "incident", "vital_sign", "toilet"] },
  emotion: { label: "情緒與互動", icon: "smile", color: "emotion", categories: ["emotion"] },
  other: { label: "其他紀錄", icon: "records", color: "other", categories: ["general", "other"] },
} as const;
export type RecordGroup = keyof typeof recordGroups;
export const taipeiDay = (date = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(date);
export function shiftDay(day: string, delta: number) {
  const parsed = new Date(`${day}T00:00:00Z`); parsed.setUTCDate(parsed.getUTCDate() + delta); return parsed.toISOString().slice(0, 10);
}
export const sevenDays = (end = taipeiDay()) => Array.from({ length: 7 }, (_, i) => shiftDay(end, i - 6));
export const localTimestamp = (date = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(date).replace(" ", "T");
export function fromTaipeiInput(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error("無效時間");
  const parsed=new Date(`${value}:00+08:00`);
  if (!Number.isFinite(parsed.getTime()) || localTimestamp(parsed)!==value) throw new Error("無效時間");
  return parsed.toISOString();
}
export const displayDay = (day: string) => new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric", weekday: "short" }).format(new Date(`${day}T12:00:00+08:00`));
export type Measurement = MeasurementInput & { id: string; elderly_profile_id: string; created_by: string; created_at: string; updated_at: string; details?: HealthDetails|null };
export function eligibleMeasurements(rows: Measurement[], profile: string, now = new Date()) {
  return rows.filter(row => {
    const time = Date.parse(row.measured_at);
    return row.elderly_profile_id === profile && Number.isFinite(time) && time <= now.getTime();
  });
}
export type AppRecordInput = DailyCareInput & { event_time: string | null; source: "manual" | "voice" };
export type AppRecord = AppRecordInput & { id: string; elderly_profile_id: string; created_by: string; version: number; created_at: string; updated_at: string };
export type RecordRevision = { id: string; action: string; occurred_at: string; actor_user_id: string; before_data: Partial<AppRecord> | null; after_data: Partial<AppRecord> | null };
export type SpaceContext = { family_id: string; elderly_profile_id: string; user_id: string; role: "admin" | "caregiver" | "member"; can_manage: boolean; can_contribute: boolean };
export type SpaceMember = { id: string; family_id: string; user_id: string; role: SpaceContext["role"]; status: "active" | "invited" | "revoked"; name: string; assigned: boolean };
export type AuthorizedReminder = {id:string;title:string;description:string;category:string;scheduled_time:string|null;requires_confirmation:boolean};
export function measurementSeries(rows: Measurement[], metric: Metric, end = taipeiDay()) {
  const days=sevenDays(end), inRange=rows.filter(r=>r.measurement_type===metric&&Number.isFinite(Date.parse(r.measured_at))&&days.includes(taipeiDay(new Date(r.measured_at))));
  const usable=inRange.flatMap(row=>{
    if(row.details&&row.details.quality!=="VALID"||inspectMeasurement(row).state!=="VALID")return [];
    const value=normalizeValue(metric,row.unit,row.value);
    return value?[{row,value,day:taipeiDay(new Date(row.measured_at))}]:[];
  });
  const mean=(values:number[])=>values.length?Number((values.reduce((sum,n)=>sum+n,0)/values.length).toFixed(2)):null;
  const primary=(p:typeof usable[number])=>"systolic" in p.value?p.value.systolic:p.value.value;
  const secondary=(p:typeof usable[number])=>"diastolic" in p.value?[p.value.diastolic]:[];
  return {days,count:usable.length,excluded:inRange.length-usable.length,average:mean(usable.map(primary)),secondaryAverage:mean(usable.flatMap(secondary)),samples:usable,
    points:days.map(day=>{const daily=usable.filter(p=>p.day===day);return {day,primary:mean(daily.map(primary)),secondary:mean(daily.flatMap(secondary))};})};
}
