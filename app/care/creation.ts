import { validateBasicProfile } from "./profiles.ts";

export const elderRelationshipOptions = { father: "父親", mother: "母親", grandfather: "祖父", grandmother: "祖母", maternal_grandfather: "外祖父", maternal_grandmother: "外祖母", family: "其他家人", professional: "專業照護者", other: "其他" };
export type AllergyStatus = "known" | "none" | "unknown";
export type AccountContact = { name: string; phone: string };
export type CreationDraft = {
  name: string; birth_date: string; creator_relationship: string;
  chronic_conditions: string[]; medication_allergy_status: AllergyStatus;
  medication_allergies: string[]; medication_allergy_confirmed: boolean;
  care_notes: string;
  contact_mode: "later" | "account" | "other";
  emergency_name: string; emergency_relationship: string; emergency_phone: string;
};
export const emptyCreationDraft: CreationDraft = {
  name: "", birth_date: "", creator_relationship: "", chronic_conditions: [],
  medication_allergy_status: "unknown", medication_allergies: [], medication_allergy_confirmed: false,
  care_notes: "", contact_mode: "later", emergency_name: "", emergency_relationship: "", emergency_phone: "",
};
export function validateCreationBasic(draft: CreationDraft) {
  const problem = validateBasicProfile({ name: draft.name, birth_date: draft.birth_date || null, care_notes: "" });
  if (problem) return problem;
  if (draft.creator_relationship && !Object.hasOwn(elderRelationshipOptions, draft.creator_relationship)) return "請選擇與照護對象的關係。";
  return null;
}
export function validateCreation(draft: CreationDraft) {
  const problem = validateCreationBasic(draft);
  if (problem) return problem;
  if (!draft.medication_allergy_confirmed) return "請確認藥物過敏狀態；不確定時可保留「尚未確認」。";
  const allergyProblem = validateMedicationAllergies(draft.medication_allergy_status, draft.medication_allergies);
  if (allergyProblem) return allergyProblem;
  for (const entries of [draft.chronic_conditions, draft.medication_allergies]) {
    if (entries.length > 30 || entries.some(entry => !entry.trim() || entry.length > 80)) return "各類最多 30 項，每項名稱請控制在 80 字內。";
  }
  if (draft.care_notes.length > 2000) return "照護注意事項請控制在 2,000 字內。";
  if (!["later", "account", "other"].includes(draft.contact_mode)) return "請選擇緊急聯絡方式。";
  if (draft.contact_mode !== "later") {
    if (!draft.emergency_name.trim()) return "請填寫緊急聯絡人姓名，或選擇「稍後設定」。";
    if (draft.emergency_name.length > 120 || draft.emergency_relationship.length > 80) return "緊急聯絡人資料過長，請縮短後重試。";
    if (!/^[+\d\s().#xX分機-]{3,120}$/.test(draft.emergency_phone.trim()) || !/\d/.test(draft.emergency_phone)) return "請填寫有效的緊急聯絡電話，或選擇「稍後設定」。";
  }
  return null;
}
export function validateMedicationAllergies(status: string, entries: string[]) {
  if (!["known", "none", "unknown"].includes(status)) return "請選擇藥物過敏狀態。";
  if (status === "known" && !entries.length) return "請加入至少一項已知過敏藥物。";
  if (entries.length > 30 || entries.some(entry => !entry.trim() || entry.length > 80)) return "藥物名稱最多 30 項，每項請控制在 80 字內。";
  return null;
}
/** Explicit allowlist: no contact modes, account metadata or caregiver designation goes to the DB. */
export function creationPayload(draft: CreationDraft) {
  return {
    name: draft.name.trim(), birth_date: draft.birth_date || null, creator_relationship: draft.creator_relationship || null,
    chronic_conditions: [...new Set(draft.chronic_conditions.map(c => c.trim()))],
    medication_allergy_status: draft.medication_allergy_status,
    medication_allergies: [...new Set(draft.medication_allergies.map(c => c.trim()))],
    medication_allergy_confirmed: draft.medication_allergy_confirmed,
    care_notes: draft.care_notes,
    emergency_name: draft.contact_mode === "later" ? "" : draft.emergency_name.trim(),
    emergency_relationship: draft.contact_mode === "later" ? "" : draft.emergency_relationship.trim(),
    emergency_phone: draft.contact_mode === "later" ? "" : draft.emergency_phone.trim(),
    completion_dismissed: true,
  };
}
export type ProfileCreationInput = ReturnType<typeof creationPayload>;
