import type { SupabaseClient } from "@supabase/supabase-js";
import { careRecordToday } from "./dailyCare.ts";

export const arrangementCategories = { general: "一般安排", meals: "飲食", medication: "用藥提醒", health: "健康量測", activity: "活動", hygiene: "清潔照護", appointment: "看診與檢查" };
export const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
export type ArrangementInput = {
  title: string; description: string; category: keyof typeof arrangementCategories;
  scheduled_time: string | null; recurrence_type: "daily" | "weekly" | "once";
  recurrence_days: number[]; scheduled_date: string | null; requires_confirmation: boolean;
  effective_from: string; effective_until: string | null;
};
export type CareArrangement = ArrangementInput & { id: string; user_id: string; elderly_profile_id: string; is_active: boolean; created_at: string };
export type ReportStatus = "completed" | "not_done" | "pending_later";
export type ArrangementReport = {
  id: string; arrangement_id: string; user_id: string; elderly_profile_id: string; scheduled_date: string;
  status: ReportStatus; notes: string; reported_by: string; reported_at: string; version: number;
  arrangement_snapshot: ArrangementInput;
};
export const arrangementPageSize = 30;
export function validCareDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1800-01-01" || value > "9999-12-31") return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function careWeekday(date: string) {
  if (!validCareDate(date)) throw new Error("INVALID_DATE");
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}
export function validateArrangement(input: ArrangementInput) {
  if (!input.title.trim() || input.title.trim().length > 120) return "請填寫 1–120 字的安排名稱。";
  if (input.description.length > 2000) return "安排說明請在 2,000 字以內。";
  if (!Object.hasOwn(arrangementCategories, input.category)) return "請選擇有效的安排類型。";
  if (input.scheduled_time !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.scheduled_time)) return "請填寫有效的時間。";
  if (!["daily", "weekly", "once"].includes(input.recurrence_type)) return "請選擇有效的重複方式。";
  if (!validCareDate(input.effective_from) || (input.effective_until !== null && (!validCareDate(input.effective_until) || input.effective_until < input.effective_from))) return "請確認開始與結束日期。";
  if (typeof input.requires_confirmation !== "boolean") return "請確認是否需要完成回報。";
  if (!Array.isArray(input.recurrence_days) || input.recurrence_days.length > 7 || input.recurrence_days.some(day => !Number.isInteger(day) || day < 0 || day > 6) || new Set(input.recurrence_days).size !== input.recurrence_days.length) return "請選擇有效的星期。";
  if (input.recurrence_type === "weekly" && !input.recurrence_days.length) return "每週安排至少要選一天。";
  if (input.recurrence_type !== "weekly" && input.recurrence_days.length) return "只有每週安排需要選擇星期。";
  if (input.recurrence_type === "once") {
    if (!input.scheduled_date || !validCareDate(input.scheduled_date) || input.scheduled_date !== input.effective_from || input.effective_until !== input.scheduled_date) return "請選擇單次安排的日期。";
  } else if (input.scheduled_date !== null) return "重複安排不需要單次日期。";
  return null;
}
export function arrangementPayload(input: ArrangementInput) {
  return { title: input.title.trim(), description: input.description, category: input.category, scheduled_time: input.scheduled_time,
    recurrence_type: input.recurrence_type, recurrence_days: [...input.recurrence_days].sort(), scheduled_date: input.scheduled_date,
    requires_confirmation: input.requires_confirmation, effective_from: input.effective_from, effective_until: input.effective_until };
}
/** Date-only arithmetic: never convert a Taiwan calendar day through local UTC midnight. */
export function arrangementOccursOn(item: CareArrangement, day: string) {
  if (!validCareDate(day) || !item.is_active || day < item.effective_from || (item.effective_until && day > item.effective_until)) return false;
  if (item.recurrence_type === "once") return item.scheduled_date === day;
  if (item.recurrence_type === "weekly") return item.recurrence_days.includes(careWeekday(day));
  return item.recurrence_type === "daily";
}
export function arrangementStatus(item: Pick<ArrangementInput, "requires_confirmation" | "category">, report?: ArrangementReport) {
  if (!item.requires_confirmation) return "提醒即可，不需回報";
  if (!report) return "尚未回報";
  if (report.status === "completed") return item.category === "medication" ? "已回報服用" : "已回報完成";
  return report.status === "not_done" ? "今天未執行" : "稍後回報";
}
export async function createArrangement(client: SupabaseClient, userId: string, profileId: string, id: string, input: ArrangementInput) {
  const problem = validateArrangement(input);
  if (problem) throw new Error(problem);
  const payload = arrangementPayload(input);
  const result = await client.from("care_arrangements").insert({ ...payload, id, user_id: userId, elderly_profile_id: profileId }).select().single();
  if (result.error?.code === "23505") {
    const existing = await client.from("care_arrangements").select("*").eq("id", id).eq("user_id", userId).eq("elderly_profile_id", profileId).single();
    if (!existing.error && existing.data && Object.entries(payload).every(([key, value]) => JSON.stringify(existing.data[key]) === JSON.stringify(value) || (key === "scheduled_time" && `${value}:00` === existing.data[key]))) return existing.data as CareArrangement;
    throw new Error("ARRANGEMENT_RETRY_CONFLICT");
  }
  if (result.error) throw result.error;
  if (!result.data) throw new Error("SAVE_FAILED");
  return result.data as CareArrangement;
}
export async function loadTodayArrangements(client: SupabaseClient, userId: string, profileId: string, day = careRecordToday(), offset = 0) {
  const weekday = careWeekday(day);
  const result = await client.from("care_arrangements").select("*").eq("user_id", userId).eq("elderly_profile_id", profileId).eq("is_active", true)
    .lte("effective_from", day).or(`effective_until.is.null,effective_until.gte.${day}`)
    .or(`recurrence_type.eq.daily,and(recurrence_type.eq.weekly,recurrence_days.cs.{${weekday}}),and(recurrence_type.eq.once,scheduled_date.eq.${day})`)
    .order("scheduled_time", { ascending: true, nullsFirst: false }).order("title", { ascending: true }).order("id", { ascending: true }).range(offset, offset + arrangementPageSize);
  if (result.error) throw result.error;
  const rows = (result.data || []) as CareArrangement[];
  const arrangements = rows.slice(0, arrangementPageSize).filter(row => arrangementOccursOn(row, day));
  const ids = arrangements.map(row => row.id);
  const reportsResult = ids.length ? await client.from("care_arrangement_reports").select("*").eq("user_id", userId).eq("elderly_profile_id", profileId).eq("scheduled_date", day).in("arrangement_id", ids) : { data: [], error: null };
  if (reportsResult.error) throw reportsResult.error;
  return { arrangements, reports: (reportsResult.data || []) as ArrangementReport[], more: rows.length > arrangementPageSize };
}
export async function saveArrangementReport(client: SupabaseClient, userId: string, item: CareArrangement, day: string, status: ReportStatus, notes: string, id: string, previous?: ArrangementReport) {
  if (!arrangementOccursOn(item, day) || !item.requires_confirmation || day !== careRecordToday()) throw new Error("REPORT_NOT_ALLOWED");
  if (!["completed", "not_done", "pending_later"].includes(status) || notes.length > 2000) throw new Error("INVALID_REPORT");
  const payload = { status, notes };
  const result = previous
    ? await client.from("care_arrangement_reports").update(payload).eq("id", previous.id).eq("version", previous.version).eq("user_id", userId).eq("elderly_profile_id", item.elderly_profile_id).select().maybeSingle()
    : await client.from("care_arrangement_reports").insert({ ...payload, id, arrangement_id: item.id, elderly_profile_id: item.elderly_profile_id, user_id: userId, scheduled_date: day }).select().single();
  // Recover only our exact request after an uncertain response; never overwrite another tab's report.
  if (!previous && result.error?.code === "23505") {
    const existing = await client.from("care_arrangement_reports").select("*").eq("id", id).eq("user_id", userId).eq("elderly_profile_id", item.elderly_profile_id).eq("arrangement_id", item.id).eq("scheduled_date", day).single();
    if (!existing.error && existing.data?.status === status && existing.data?.notes === notes) return existing.data as ArrangementReport;
    throw new Error("REPORT_CONFLICT");
  }
  if (result.error) throw result.error;
  if (!result.data) throw new Error("REPORT_CONFLICT");
  return result.data as ArrangementReport;
}
