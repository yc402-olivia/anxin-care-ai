import { validateBasicProfile } from "./profiles.ts";

export const elderRelationshipOptions = { father: "父親", mother: "母親", grandfather: "祖父", grandmother: "祖母", maternal_grandfather: "外祖父", maternal_grandmother: "外祖母", family: "其他家人", professional: "專業照護者", other: "其他" };
// Preserve existing relationship codes and keep user-entered labels separate.
export function relationshipLabel(value?:string|null) {
  if(!value)return "";
  if(value.startsWith("custom:"))return value.slice(7);
  return Object.hasOwn(elderRelationshipOptions,value) ? elderRelationshipOptions[value as keyof typeof elderRelationshipOptions] : value;
}
export function relationshipValue(label:string) {
  if(!label)return "";
  return Object.entries(elderRelationshipOptions).find(([,v])=>v===label)?.[0] ?? "custom:"+label;
}
export function validRelationship(value:string) {
  return !value || Object.hasOwn(elderRelationshipOptions,value) || /^custom:[^\r\n]{1,40}$/u.test(value);
}
export type AllergyStatus = "known" | "none" | "unknown";
export type AccountContact = { name: string; phone: string };
export type CreationDraft = {
  name: string; birth_date: string; creator_relationship: string;
  chronic_conditions: string[]; medication_allergy_status: AllergyStatus | null;
  medication_allergies: string[]; medication_allergy_confirmed: boolean;
  care_notes: string;
  contact_mode: "later" | "account" | "other";
  emergency_name: string; emergency_relationship: string; emergency_phone: string;
};
export const emptyCreationDraft: CreationDraft = {
  name: "", birth_date: "", creator_relationship: "", chronic_conditions: [],
  medication_allergy_status: null, medication_allergies: [], medication_allergy_confirmed: false,
  care_notes: "", contact_mode: "later", emergency_name: "", emergency_relationship: "", emergency_phone: "",
};
export function validateCreationBasic(draft: CreationDraft) {
  const problem = validateBasicProfile({ name: draft.name, birth_date: draft.birth_date || null, care_notes: "" });
  if (problem) return problem;
  if (!validRelationship(draft.creator_relationship)) return "關係請填寫 40 字以內。";
  return null;
}
export function validateCreation(draft: CreationDraft) {
  const problem = validateCreationBasic(draft);
  if (problem) return problem;
  if (!draft.medication_allergy_status) return "請選擇藥物過敏情況。";
  if (!draft.medication_allergy_confirmed) return "請勾選確認藥物過敏情況。";
  const allergyProblem = validateMedicationAllergies(draft.medication_allergy_status, draft.medication_allergies);
  if (allergyProblem) return allergyProblem;
  if (draft.chronic_conditions.length > 30 || draft.chronic_conditions.some(entry => !entry.trim() || entry.length > 80))
    return "疾病最多 30 項，每項名稱請控制在 80 字內。";
  if (draft.care_notes.length > 2000) return "照護注意事項請控制在 2,000 字內。";
  if (!["later", "account", "other"].includes(draft.contact_mode)) return "請選擇緊急聯絡方式。";
  if (draft.contact_mode !== "later") {
    if (!draft.emergency_name.trim()) return "請填寫緊急聯絡人姓名，或選擇「稍後設定」。";
    if (draft.emergency_name.length > 120 || draft.emergency_relationship.length > 80) return "緊急聯絡人資料過長，請縮短後重試。";
    if (!validContactPhone(draft.emergency_phone)) return "請填寫有效的緊急聯絡電話，或選擇「稍後設定」。";
  }
  return null;
}
export const medicationNameLimit = 512;
export function validateMedicationAllergies(status: string, entries: string[]) {
  if (!["known", "none", "unknown"].includes(status)) return "請選擇藥物過敏狀態。";
  if (status === "known" && !entries.length) return "請加入至少一項已知過敏藥物。";
  if (entries.length > 30 || entries.some(entry => !entry.trim() || entry.length > medicationNameLimit)) return `藥物名稱最多 30 項，每項請控制在 ${medicationNameLimit} 字內。`;
  return null;
}
/** Explicit allowlist: no contact modes, account metadata or caregiver designation goes to the DB. */
export function creationPayload(draft: CreationDraft) {
  if (!draft.medication_allergy_status) throw new Error("請選擇藥物過敏情況。");
  return {
    name: draft.name.trim(), birth_date: draft.birth_date || null, creator_relationship: relationshipValue(relationshipLabel(draft.creator_relationship).trim()) || null,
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

export type CreationErrors = Partial<Record<"name"|"birth"|"status"|"drug"|"confirm"|"condition"|"emergency_name"|"emergency_phone"|"emergency_relationship",string>>;
export function creationErrors(draft:CreationDraft,step:number,pending={condition:"",allergy:""}):CreationErrors {
  const errors:CreationErrors={};
  if(step===1){
    if(!draft.name.trim())errors.name="請填寫姓名或暱稱。";
    if(draft.birth_date && validateBasicProfile({name:"_",birth_date:draft.birth_date,care_notes:""}))
      errors.birth="請輸入有效生日（YYYY/MM/DD），日期不能晚於今天。";
    return errors;
  }
  if(!draft.medication_allergy_status)errors.status="請選擇藥物過敏情況。";
  if(draft.medication_allergy_status==="known"){
    if(pending.allergy.trim())errors.drug="請按「＋」加入藥物，或清空尚未加入的文字。";
    else if(!draft.medication_allergies.length)errors.drug="請加入至少一項已知過敏藥物。";
  }
  if(!draft.medication_allergy_confirmed)errors.confirm="請勾選確認藥物過敏情況。";
  if(pending.condition.trim())errors.condition="請按「＋」加入疾病或清空尚未加入的文字。";
  if(draft.contact_mode!=="later"){
    if(!draft.emergency_name.trim())errors.emergency_name="請填寫聯絡人姓名。";
    if(!draft.emergency_phone.trim())errors.emergency_phone="請填寫聯絡電話。";
    else if(!validContactPhone(draft.emergency_phone))errors.emergency_phone="請輸入有效的聯絡電話。";
  }
  return errors;
}

function validContactPhone(phone:string){return /^[+\d\s().#xX分機-]{3,120}$/.test(phone.trim()) && /\d/.test(phone);}
