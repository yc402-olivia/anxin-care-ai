"use client";

import { useEffect, useRef, useState } from "react";
import { ChronicConditionSelector, EmergencyContactForm, MedicationAllergySelector } from "./CareInfoFields";
import { CareInstructionsField } from "./CareInstructions";
import { creationPayload, elderRelationshipOptions, emptyCreationDraft, validateCreation, validateCreationBasic, type AccountContact, type CreationDraft, type ProfileCreationInput } from "./creation";
import { calendarDate } from "./profiles";

export function ElderBasicInfoStep({ draft, onChange, error }: { draft: CreationDraft; onChange: (value: Partial<CreationDraft>) => void; error: string }) {
  return <div className="care-wizard-fields"><h3>建立照護對象檔案</h3><p className="care-muted">先填寫基本資料，建立照護檔案。</p><label className="care-field"><span>姓名或暱稱 <span aria-hidden="true">*</span></span><input name="name" required value={draft.name} maxLength={80} placeholder="例如：小安" aria-invalid={!!error && !draft.name.trim()} onChange={e => onChange({ name: e.target.value })} /></label><label className="care-field"><span>生日 <small>（選填）</small></span><input type="date" name="birth_date" value={draft.birth_date} min="1800-01-01" max={calendarDate()} onInput={e => onChange({ birth_date: e.currentTarget.value })} onChange={e => onChange({ birth_date: e.target.value })} /></label><label className="care-field"><span>與照護對象的關係 <small>（選填）</small></span><select name="creator_relationship" value={draft.creator_relationship} onChange={e => onChange({ creator_relationship: e.target.value })}><option value="">稍後填寫</option>{Object.entries(elderRelationshipOptions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><p className="care-muted care-small">僅記錄關係，不會自動指定主要照護者或開放他人權限。</p></div>;
}
export function ElderCareInfoStep({ draft, onChange, account, onPending }: { draft: CreationDraft; onChange: (value: Partial<CreationDraft>) => void; account: AccountContact; onPending: (key: "condition" | "allergy", value: string) => void }) {
  return <div className="care-wizard-fields"><h3>讓照護更安心</h3><p className="care-muted">確認藥物過敏狀態即可開始；不知道時可選「尚未確認」，其他資料都可稍後補充。</p>
    <MedicationAllergySelector status={draft.medication_allergy_status} entries={draft.medication_allergies} confirmed={draft.medication_allergy_confirmed} onStatus={value => onChange({ medication_allergy_status: value, medication_allergy_confirmed: false })} onEntries={value => onChange({ medication_allergies: value })} onConfirm={value => onChange({ medication_allergy_confirmed: value })} onPending={value => onPending("allergy", value)} />
    <CareInstructionsField value={draft.care_notes} onChange={value => onChange({ care_notes: value })} />
    <details className="care-optional-details"><summary>補充健康與聯絡資料（選填）</summary><ChronicConditionSelector value={draft.chronic_conditions} onChange={value => onChange({ chronic_conditions: value })} onPending={value => onPending("condition", value)} /><EmergencyContactForm draft={draft} onChange={onChange} account={account} /></details>
  </div>;
}

export function ElderCreationWizard({ onSave, saving, error, account }: { onSave: (input: ProfileCreationInput) => void; saving: boolean; error: string; account: AccountContact }) {
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState<CreationDraft>({ ...emptyCreationDraft });
  const [validation, setValidation] = useState("");
  const [pending, setPending] = useState({ condition: "", allergy: "" });
  const form = useRef<HTMLFormElement>(null);
  const onChange = (value: Partial<CreationDraft>) => setDraft(current => ({ ...current, ...value, ...(value.medication_allergies ? { medication_allergy_confirmed: false } : {}) }));
  useEffect(() => {
    form.current?.closest("dialog")?.scrollTo({ top: 0 });
    form.current?.closest(".care-dialog-body")?.scrollTo({ top: 0 });
    if (step === 2 || window.matchMedia("(max-width: 700px)").matches) {
      form.current?.querySelector<HTMLElement>(`[data-step="${step}"]`)?.focus({ preventScroll: true });
    } else form.current?.querySelector<HTMLInputElement>('input[name="name"]')?.focus({ preventScroll: true });
  }, [step]);
  return <form ref={form} className="care-profile-form care-creation-wizard" noValidate onSubmit={e => {
    e.preventDefault(); if (saving) return;
    const fields = new FormData(e.currentTarget);
    const candidate = step === 1 ? { ...draft, name: String(fields.get("name") || ""), birth_date: String(fields.get("birth_date") || "") } : draft;
    const problem = step === 1 ? validateCreationBasic(candidate) : validateCreation(draft);
    const pendingProblem = step === 2 && (pending.condition.trim() || (draft.medication_allergy_status === "known" && pending.allergy.trim())) ? "請先加入或清除尚未加入的疾病或藥物名稱。" : "";
    setValidation(problem || pendingProblem);
    if (problem || pendingProblem) return;
    if (step === 1) { setDraft(candidate); setStep(2); return; }
    onSave(creationPayload(draft));
  }}>
    <div className="care-wizard-progress" role="status"><span>Step {step} of 2 — {step === 1 ? "基本資料" : "重要照護資訊"}</span><div aria-hidden="true"><i /><i className={step === 2 ? "is-active" : ""} /></div></div>
    <fieldset disabled={saving}>
      {/* Keep both steps mounted so custom-entry buffers and date values survive Back/Next. */}
      <div data-step="1" tabIndex={-1} hidden={step !== 1}><ElderBasicInfoStep draft={draft} onChange={onChange} error={validation} /></div>
      <div data-step="2" tabIndex={-1} hidden={step !== 2}><ElderCareInfoStep draft={draft} onChange={onChange} account={account} onPending={(key, value) => setPending(current => ({ ...current, [key]: value }))} /></div>
    </fieldset>
    {(validation || (step === 2 && error)) && <p role="alert" className="care-notice care-notice-error">{validation || error}</p>}
    <div className="care-form-actions care-wizard-actions">{step === 2 && <button type="button" className="care-button care-button-secondary" disabled={saving} onClick={() => { setValidation(""); setStep(1); }}>← 上一步</button>}<button className="care-button" disabled={saving}>{saving ? "建立中…" : step === 1 ? "下一步 →" : "建立照護對象檔案 →"}</button></div>
  </form>;
}
