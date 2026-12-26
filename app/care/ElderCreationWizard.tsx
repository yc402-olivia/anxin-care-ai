"use client";

import { SpaceBackButton } from "./SpaceBackButton";
import { useId, useEffect, useRef, useState } from "react";
import { ChronicConditionSelector, EmergencyContactForm, MedicationAllergySelector } from "./CareInfoFields";
import { CareInstructionsField } from "./CareInstructions";
import { creationErrors, type CreationErrors, creationPayload, relationshipLabel, relationshipValue, emptyCreationDraft, validateCreation, validateCreationBasic, type AccountContact, type CreationDraft, type ProfileCreationInput } from "./creation";
import { ArrowRight } from "lucide-react";
import { makeThumbnail, SpacePortrait } from "./SpacePortrait";
import { SpacePicker } from "./SpacePickers";

export function ElderBasicInfoStep({ draft, onChange, errors }: { draft: CreationDraft; onChange: (value: Partial<CreationDraft>) => void; errors: CreationErrors }) {
  const nameId=useId();
  return <div className="care-wizard-fields"><h3>建立照護對象檔案</h3><p className="care-muted">先填寫基本資料，建立照護檔案。</p><label className="care-field"><span>姓名或暱稱 <span aria-hidden="true">*</span></span><input name="name" required value={draft.name} maxLength={80} aria-invalid={!!errors.name} aria-describedby={errors.name?nameId:undefined} onChange={e => onChange({ name: e.target.value })} />{errors.name && <span role="alert" className="field-warning" id={nameId}>{errors.name}</span>}</label>
    <SpacePicker issue={errors.birth} field="birth_date" value={draft.birth_date} change={onChange}/>
    <label className="care-field">
      <span>與照護對象的關係 <small>（選填）</small></span>
      <input name="creator_relationship" maxLength={40} placeholder="例如：女兒" value={relationshipLabel(draft.creator_relationship)}
        onChange={e=>onChange({creator_relationship:relationshipValue(e.target.value)})}/>
    </label>
    <p className="care-muted care-small">僅記錄關係，不會自動指定主要照護者或開放他人權限。</p></div>;
}
export function ElderCareInfoStep({ draft, onChange, account, onPending, errors }: { errors:CreationErrors; draft: CreationDraft; onChange: (value: Partial<CreationDraft>) => void; account: AccountContact; onPending: (key: "condition" | "allergy", value: string) => void }) {
  return <div className="care-wizard-fields"><h3>讓照護更安心</h3>
    <MedicationAllergySelector errors={errors} required status={draft.medication_allergy_status} entries={draft.medication_allergies} confirmed={draft.medication_allergy_confirmed} onStatus={value => onChange({ medication_allergy_status: value, medication_allergy_confirmed: false })} onEntries={value => onChange({ medication_allergies: value })} onConfirm={value => onChange({ medication_allergy_confirmed: value })} onPending={value => onPending("allergy", value)} />
    <CareInstructionsField value={draft.care_notes} onChange={value => onChange({ care_notes: value })} />
    <details className="care-optional-details"><summary>補充健康與聯絡資料（選填）</summary><ChronicConditionSelector issue={errors.condition} value={draft.chronic_conditions} onChange={value => onChange({ chronic_conditions: value })} onPending={value => onPending("condition", value)} /><EmergencyContactForm errors={errors} draft={draft} onChange={onChange} account={account} /></details>
  </div>;
}

export function ElderCreationWizard({ onSave, saving, error, account, page, onNext, onBack }: { page?:1|2; onNext?:()=>void; onBack?:()=>void; onSave: (input: ProfileCreationInput, photo?:string) => void; saving: boolean; error: string; account: AccountContact }) {
  const [localStep, setStep] = useState(1);
  const step=page ?? localStep;
  const [photo,setPhoto]=useState("");
  const [reading,setReading]=useState(false);
  const file=useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<CreationDraft>({ ...emptyCreationDraft });
  const [validation, setValidation] = useState("");
  const [pending, setPending] = useState({ condition: "", allergy: "" });
  const [attempt,setAttempt]=useState(0);
  const [showDrugIssue,setShowDrugIssue]=useState(false);
  const errors=attempt ? creationErrors(draft,step,pending) : {};
  if(!showDrugIssue)delete errors.drug;
  useEffect(()=>{setAttempt(0);setValidation("");},[step]);
  useEffect(()=>{
    if(!attempt)return;
    const current=form.current?.querySelector<HTMLElement>('[data-step]:not([hidden])');
    current?.querySelectorAll("details:has([aria-invalid=true])").forEach(node=>node.setAttribute("open",""));
    const first=current?.querySelector<HTMLElement>('[aria-invalid=true]');
    if(!first)return;
    first.focus({preventScroll:true});
    const group=first.closest(".care-radio-group,.care-field,.care-confirm-allergy") || first;
    group.scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  },[attempt]);
  const form = useRef<HTMLFormElement>(null);
  const onChange = (value: Partial<CreationDraft>) => setDraft(current => ({ ...current, ...value, ...(value.medication_allergies ? { medication_allergy_confirmed: false } : {}) }));
  useEffect(() => {
    if(page) return;
    form.current?.closest("dialog")?.scrollTo({ top: 0 });
    form.current?.closest(".care-dialog-body")?.scrollTo({ top: 0 });
    if (step === 2 || window.matchMedia("(max-width: 700px)").matches) {
      form.current?.querySelector<HTMLElement>(`[data-step="${step}"]`)?.focus({ preventScroll: true });
    } else form.current?.querySelector<HTMLInputElement>('input[name="name"]')?.focus({ preventScroll: true });
  }, [step,page]);
  return <form ref={form} className="care-profile-form care-creation-wizard" noValidate onSubmit={e => {
    e.preventDefault(); if (saving || reading) return;
    const fields = new FormData(e.currentTarget);
    const candidate = step === 1 ? { ...draft, name: String(fields.get("name") || ""), birth_date: String(fields.get("birth_date") || "") } : draft;
    const problem = step === 1 ? validateCreationBasic(candidate) : validateCreation(draft);
    if(Object.keys(creationErrors(candidate,step,pending)).length){
      setValidation("");
      setShowDrugIssue(!!creationErrors(candidate,step,pending).drug);
      setAttempt(n=>n+1);
      return;
    }
    setValidation(problem || "");
    if(problem)return;
    setAttempt(0);
    if (step === 1) { setDraft(candidate); if(onNext) onNext(); else setStep(2); return; }
    onSave(creationPayload(draft),photo);
  }}>
    {!page && <div className="care-wizard-progress" role="status"><span>Step {step} of 2 — {step === 1 ? "基本資料" : "重要照護資訊"}</span><div aria-hidden="true"><i /><i className={step === 2 ? "is-active" : ""} /></div></div>}
    {page===1 && <div className="new-space-photo">
      <input hidden type="file" ref={file} accept="image/jpeg,image/png,image/webp" onChange={async e=>{
        const image=e.target.files?.[0]; if(!image)return;
        e.target.value=""; setReading(true);setValidation("");
        try { setPhoto(await makeThumbnail(image)); }
        catch(err){ setValidation(err instanceof Error?err.message:"無法讀取圖片"); }
        finally {setReading(false);}
      }}/>
      <button type="button" onClick={()=>file.current?.click()} disabled={reading}>
        <SpacePortrait account="" id="new" preview={photo} person="mother"/>
        {reading?"讀取中…":photo?"更換頭像":"上傳頭像（選填）"}
      </button>
      {photo && <button type="button" disabled={reading} onClick={()=>setPhoto("")}>移除頭像</button>}
      {photo && <small>頭像只儲存在此裝置</small>}
    </div>}
    <fieldset disabled={saving}>
      {/* Keep both steps mounted so custom-entry buffers and date values survive Back/Next. */}
      <div data-step="1" tabIndex={-1} hidden={step !== 1}><ElderBasicInfoStep draft={draft} onChange={onChange} errors={errors} /></div>
      <div data-step="2" tabIndex={-1} hidden={step !== 2}><ElderCareInfoStep errors={errors} draft={draft} onChange={onChange} account={account} onPending={(key,value)=>{
        if(key==="allergy")setShowDrugIssue(false);
        setPending(current=>({...current,[key]:value}));
      }} /></div>
    </fieldset>
    {(validation || (step === 2 && error)) && <p role="alert" className="care-notice care-notice-error">{validation || error}</p>}
    {page ? <div className="setup-actions">
      <SpaceBackButton disabled={saving || reading} onClick={()=>{setValidation("");onBack?.();}} label={step===1?"返回":"上一步"}/>
      <button type="submit" disabled={saving || reading}>{saving?"建立中…":step===1?"下一步":"建立空間"}<ArrowRight size={20} strokeWidth={1.5}/></button>
    </div> : <div className="care-form-actions care-wizard-actions">{step === 2 && <button type="button" className="care-button care-button-secondary" disabled={saving} onClick={() => { setValidation(""); setStep(1); }}>← 上一步</button>}<button className="care-button" disabled={saving}>{saving ? "建立中…" : step === 1 ? "下一步 →" : "建立照護對象檔案 →"}</button></div>}
  </form>;
}
