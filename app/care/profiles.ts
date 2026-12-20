export type ElderlyProfile = {
  id: string;
  user_id: string;
  family_id?: string;
  name: string;
  birth_date: string | null;
  primary_caregiver: string;
  emergency_name: string;
  emergency_phone: string;
  care_notes: string;
  allergies: string;
  medical_conditions: string;
  mobility_notes: string;
  dietary_notes: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  chronic_conditions?: string[];
  allergy_status?: "known" | "none" | "unknown";
  mobility_status?: string | null;
  emergency_relationship?: string;
  completion_dismissed?: boolean;
  primary_caregiver_member_id?: string | null;
  creator_relationship?: string | null;
  medication_allergy_status?: "known" | "none" | "unknown";
  medication_allergies?: string[];
  medication_allergy_confirmed?: boolean;
};

export type ProfileInput = Pick<ElderlyProfile,
  "name" | "birth_date" | "primary_caregiver" | "emergency_name" | "emergency_phone" |
  "care_notes" | "allergies" | "medical_conditions" | "mobility_notes" | "dietary_notes"
>;

export const emptyProfile: ProfileInput = {
  name: "", birth_date: null, primary_caregiver: "", emergency_name: "", emergency_phone: "",
  care_notes: "", allergies: "", medical_conditions: "", mobility_notes: "", dietary_notes: "",
};

export type BasicProfileInput = Pick<ProfileInput, "name" | "birth_date" | "care_notes">;
export type ProfileDetailsInput = Omit<ProfileInput, "primary_caregiver"> & {
  chronic_conditions: string[];
  allergy_status: "known" | "none" | "unknown";
  mobility_status?: string | null;
  emergency_relationship: string;
  primary_caregiver_member_id: string | null;
};
export type CareTeamMember = {
  id: string; elderly_profile_id: string; user_id: string; name: string;
  role: "family" | "professional"; relationship: string; created_at: string; updated_at: string;
};
export const mobilityOptions = { independent: "可自行行走", aids: "使用輔具", assisted: "需要他人協助", wheelchair: "使用輪椅", bedridden: "臥床" };
export const relationshipOptions = { spouse: "配偶", child: "子女", sibling: "兄弟姊妹", grandchild: "孫子女", relative: "其他親屬", other: "其他", caregiver: "專業照護者" };
export const commonConditions = ["高血壓", "糖尿病", "心臟疾病", "失智症", "慢性腎臟病", "骨質疏鬆"];
export const detailsReady = (profile: ElderlyProfile) => Array.isArray(profile.chronic_conditions) && typeof profile.completion_dismissed === "boolean";

export function basicProfileFromForm(fields: FormData): BasicProfileInput {
  return { name: String(fields.get("name") || "").trim(), birth_date: String(fields.get("birth_date") || "") || null, care_notes: String(fields.get("care_notes") || "") };
}
export function validateBasicProfile(input: BasicProfileInput) {
  return validateProfile({ ...emptyProfile, ...input });
}
export function validateProfileDetails(input: ProfileDetailsInput, existingPhone?: string) {
  const problem = validateProfile({ ...input, primary_caregiver: "" });
  if (problem) return problem;
  if (input.chronic_conditions.length > 30 || input.chronic_conditions.some(c => !c.trim() || c.length > 80)) return "最多可記錄 30 項疾病，每項請控制在 80 字內。";
  if (!["known", "none", "unknown"].includes(input.allergy_status)) return "請選擇過敏資訊狀態。";
  if (input.allergy_status === "known" && !input.allergies.trim()) return "請填寫已知過敏的內容。";
  if (input.mobility_status && !(input.mobility_status in mobilityOptions)) return "請選擇有效的行動狀態。";
  if (input.emergency_relationship.length > 80) return "聯絡人關係請控制在 80 字內。";
  if (input.emergency_phone && input.emergency_phone !== existingPhone && !/^[+\d\s().#xX分機-]{3,120}$/.test(input.emergency_phone)) return "請輸入有效的聯絡電話（可包含 +、空格或分機）。";
  return null;
}

/** Use calendar dates so birthdays do not shift with UTC or daylight saving time. */
export function calendarDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function profileAge(birthDate: string | null, today = calendarDate()): number | null {
  if (!birthDate || birthDate > today) return null;
  const [year, month, day] = birthDate.split("-").map(Number);
  const [nowYear, nowMonth, nowDay] = today.split("-").map(Number);
  if (![year, month, day, nowYear, nowMonth, nowDay].every(Number.isFinite)) return null;
  return nowYear - year - (nowMonth < month || (nowMonth === month && nowDay < day) ? 1 : 0);
}

export function validateProfile(input: ProfileInput, today = calendarDate()): string | null {
  if (!input.name.trim() || input.name.trim().length > 80) return "請輸入 1–80 字的姓名或暱稱。";
  if (input.birth_date) {
    const date = new Date(`${input.birth_date}T12:00:00`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.birth_date) || Number.isNaN(date.getTime()) ||
        calendarDate(date) !== input.birth_date || input.birth_date > today || input.birth_date < "1800-01-01") {
      return "請輸入有效的生日，且日期不能晚於今天。";
    }
  }
  if ([input.primary_caregiver, input.emergency_name, input.emergency_phone].some(value => value.length > 120)) {
    return "照護者及緊急聯絡資料請控制在 120 字內。";
  }
  if ([input.care_notes, input.allergies, input.medical_conditions, input.mobility_notes, input.dietary_notes].some(value => value.length > 2000)) {
    return "各項備註請控制在 2,000 字內。";
  }
  return null;
}

export function normalizeProfile(input: ProfileInput): ProfileInput {
  return {
    name: input.name.trim(), birth_date: input.birth_date || null,
    primary_caregiver: input.primary_caregiver.trim(), emergency_name: input.emergency_name.trim(),
    emergency_phone: input.emergency_phone.trim(), care_notes: input.care_notes,
    allergies: input.allergies.trim(), medical_conditions: input.medical_conditions.trim(),
    mobility_notes: input.mobility_notes.trim(), dietary_notes: input.dietary_notes.trim(),
  };
}
