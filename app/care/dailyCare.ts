import type { SupabaseClient } from "@supabase/supabase-js";

export const dailyCareCategories = { general: "日常觀察", meals: "飲食與食慾", water: "喝水", medication: "用藥紀錄", sleep: "睡眠", discomfort: "疼痛或不適", activity: "活動與協助", incident: "跌倒或異常事件", meal: "餐食", toilet: "如廁", vital_sign: "健康數值", emotion: "情緒與互動", other: "其他" };
export type DailyCareInput = { record_date: string; category: keyof typeof dailyCareCategories; notes: string };
export type DailyCareRecord = DailyCareInput & { id: string; user_id: string; elderly_profile_id: string; created_at: string; updated_at: string };
export const dailyPageSize = 20;
export const careRecordToday = (date = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(date);

export function validateDailyCare(input: DailyCareInput, today = careRecordToday()) {
  const date = new Date(`${input.record_date}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.record_date) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== input.record_date || input.record_date < "1800-01-01" || input.record_date > today) return "請選擇有效的紀錄日期，不能晚於今天（台灣時間）。";
  if (!Object.hasOwn(dailyCareCategories, input.category)) return "請選擇紀錄類型。";
  if (!input.notes.trim() || input.notes.length > 4000) return "請填寫 1–4,000 字的照護紀錄。";
  return null;
}

/** Deliberately separate from permanent profile fields; keep original text and line breaks. */
export function dailyCarePayload(input: DailyCareInput) {
  return { record_date: input.record_date, category: input.category, notes: input.notes };
}

export async function loadDailyCare(client: SupabaseClient, userId: string, profileId: string, offset = 0) {
  const result = await client.from("care_daily_records").select("*").eq("user_id", userId).eq("elderly_profile_id", profileId)
    .order("record_date", { ascending: false }).order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + dailyPageSize);
  if (result.error) throw result.error;
  const rows = (result.data || []) as DailyCareRecord[];
  return { records: rows.slice(0, dailyPageSize), more: rows.length > dailyPageSize };
}

export async function saveDailyCare(client: SupabaseClient, userId: string, profileId: string, id: string, input: DailyCareInput, editing: boolean) {
  const problem = validateDailyCare(input);
  if (problem) throw new Error(problem);
  const payload = dailyCarePayload(input);
  const result = editing
    ? await client.from("care_daily_records").update(payload).eq("id", id).eq("user_id", userId).eq("elderly_profile_id", profileId).select().single()
    : await client.from("care_daily_records").insert({ ...payload, id, user_id: userId, elderly_profile_id: profileId }).select().single();
  // Retry with the same client-generated id after an uncertain response, without duplicating the record.
  if (!editing && result.error?.code === "23505") {
    const existing = await client.from("care_daily_records").select("*").eq("id", id).eq("user_id", userId).eq("elderly_profile_id", profileId).single();
    if (!existing.error && existing.data) {
      if (Object.entries(payload).every(([key, value]) => existing.data[key] === value)) return existing.data as DailyCareRecord;
      return saveDailyCare(client, userId, profileId, id, input, true);
    }
  }
  if (result.error) throw result.error;
  if (!result.data) throw new Error("SAVE_FAILED");
  return result.data as DailyCareRecord;
}
