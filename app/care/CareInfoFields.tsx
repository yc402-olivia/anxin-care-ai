"use client";

import { useId, useRef, useState } from "react";
import { commonConditions } from "./profiles";
import type { AccountContact, AllergyStatus, CreationDraft, CreationErrors } from "./creation";

function EntryInput({ issue, label, placeholder, onAdd, onPending, addLabel = "＋ 加入" }: { issue?:string; label: string; placeholder?: string; onAdd: (value: string) => boolean; onPending?: (value: string) => void; addLabel?: string }) {
  const issueId=useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  function add() {
    const clean = value.trim();
    if (!clean || clean.length > 80) { setError("請輸入 1–80 字的名稱。"); return; }
    if (!onAdd(clean)) { setError("最多可加入 30 項。"); return; }
    setValue(""); setError(""); onPending?.("");
  }
  return <><div className="care-custom-condition"><label className="care-field"><span>{label}</span><input aria-invalid={!!(issue || error)} aria-describedby={issue || error ? issueId:undefined} value={value} maxLength={80} placeholder={placeholder} onChange={e => { setValue(e.target.value); setError(""); onPending?.(e.target.value); }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }} /></label><button type="button" className="care-button care-button-secondary" onClick={add}>{addLabel}</button></div>{(issue || error) && <span id={issueId} className="field-warning" role="alert">{error || issue}</span>}</>;
}

export function ChronicConditionSelector({ value, onChange, onPending, issue }: { issue?:string; value: string[]; onChange: (value: string[]) => void; onPending?: (value: string) => void }) {
  const [error, setError] = useState("");
  const [otherOpen, setOtherOpen] = useState(false);
  const [pending, setPending] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const choices = [...new Set([...commonConditions, ...value])];
  function add(item: string) {
    if (value.includes(item)) return true;
    if (value.length >= 30) return false;
    onChange([...value, item]); return true;
  }
  return <section className="care-wizard-section care-condition-selector"><fieldset className="care-condition-group"><legend>慢性疾病（選填，可複選）</legend><div className="care-condition-options">{choices.map(item => <label key={item}><input type="checkbox" checked={value.includes(item)} onChange={e => {
    if (!e.target.checked) { onChange(value.filter(c => c !== item)); setError(""); }
    else if (!add(item)) setError("最多可加入 30 項疾病。");
    else setError("");
  }} /><span>{item === "其他" ? "其他（已記錄）" : item}</span></label>)}
      <label className="care-condition-other"><input type="checkbox" checked={otherOpen} aria-controls={panelId} aria-expanded={otherOpen} onChange={e => {
        const checked = e.target.checked;
        setOtherOpen(checked);
        onPending?.(checked ? pending : "");
        if (checked) window.requestAnimationFrame(() => panel.current?.querySelector<HTMLInputElement>("input")?.focus());
      }} /><span>其他</span></label>
    </div></fieldset>
    <div ref={panel} id={panelId} hidden={!otherOpen} className="care-condition-other-panel">
      <EntryInput issue={issue} label="其他疾病" placeholder="請輸入疾病名稱" addLabel="加入疾病" onAdd={add} onPending={text => { setPending(text); onPending?.(text); }} />
      {pending.trim() && <p className="care-muted care-small">填寫後請按「加入疾病」，或取消勾選「其他」暫不加入。</p>}
    </div>
    {error && <p role="alert" className="care-notice care-notice-error">{error}</p>}
  </section>;
}

export function MedicationAllergySelector({ errors={}, required=false, status, entries, onStatus, onEntries, confirmed, onConfirm, onPending }: {
  errors?:CreationErrors; required?:boolean; status: AllergyStatus | null; entries: string[]; onStatus: (value: AllergyStatus) => void; onEntries: (value: string[]) => void;
  confirmed?: boolean; onConfirm?: (value: boolean) => void; onPending?: (value: string) => void;
}) {
  const id = useId();
  return <section className="care-wizard-section"><fieldset className="care-radio-group"><legend>藥物過敏情況{required && <span aria-hidden="true"> *</span>}</legend>{([["known", "有已知藥物過敏"], ["none", "沒有已知藥物過敏"], ["unknown", "尚未確認"]] as [AllergyStatus, string][]).map(([value, text]) => <label key={value}><input type="radio" name={id} aria-invalid={!!errors.status} aria-describedby={errors.status?id+"-status":undefined} required={required} checked={status === value} onChange={() => onStatus(value)} /><span>{text}</span></label>)}
      {errors.status && <span className="field-warning" role="alert" id={id+"-status"}>{errors.status}</span>}
    </fieldset>
    <div hidden={status !== "known"}>
      <EntryInput issue={errors.drug} label="已知過敏藥物" placeholder="例如：Penicillin" onPending={onPending} onAdd={item => { if (entries.includes(item)) return true; if (entries.length >= 30) return false; onEntries([...entries, item]); return true; }} />
      {entries.length > 0 && <ul className="care-entry-chips">{entries.map(item => <li key={item}><span>{item}</span><button type="button" className="care-text-button" aria-label={`移除過敏藥物：${item}`} onClick={() => onEntries(entries.filter(a => a !== item))}>×</button></li>)}</ul>}
    </div>
    {status !== "known" && entries.length > 0 && <p className="care-muted">原有藥物名稱仍保留，切回「有已知藥物過敏」可查看。</p>}
    {onConfirm && <label className="care-confirm-allergy"><input type="checkbox" required={required} aria-invalid={!!errors.confirm} aria-describedby={errors.confirm?id+"-confirm":undefined} checked={confirmed || false} onChange={e => onConfirm(e.target.checked)} /><span>我已確認上述藥物過敏情況。</span></label>}
    {errors.confirm && <span className="field-warning" role="alert" id={id+"-confirm"}>{errors.confirm}</span>}
  </section>;
}

export function EmergencyContactForm({ draft, onChange, account, errors={} }: { errors?:CreationErrors; draft: CreationDraft; onChange: (value: Partial<CreationDraft>) => void; account: AccountContact }) {
  const id = useId();
  return <section className="care-wizard-section"><fieldset className="care-radio-group"><legend>緊急聯絡人（選填）</legend>{([["account", "使用我的聯絡資料"], ["other", "新增其他聯絡人"], ["later", "稍後設定"]] as const).map(([value, label]) => <label key={value}><input type="radio" name={id} checked={draft.contact_mode === value} onChange={() => {
    onChange({ contact_mode: value, ...(value === "account" ? { emergency_name: account.name, emergency_phone: account.phone, emergency_relationship: "" } : {}) });
  }} /><span>{label}</span></label>)}</fieldset>
    {draft.contact_mode === "account" && <p className="care-muted">請確認帳號提供的資料。{!account.phone && "帳號尚無聯絡電話，請自行補上，或選擇稍後設定。"}</p>}
    {draft.contact_mode !== "later" && <div className="care-contact-fields">{([["emergency_name", "聯絡人姓名"], ["emergency_relationship", "與照護對象的關係"], ["emergency_phone", "聯絡電話"]] as const).map(([key, label]) => <label className="care-field" key={key}><span>{label}{key === "emergency_relationship" && <small>（選填）</small>}</span><input aria-invalid={!!errors[key]} aria-describedby={errors[key]?id+key:undefined} type={key === "emergency_phone" ? "tel" : "text"} required={key !== "emergency_relationship"} maxLength={key === "emergency_relationship" ? 80 : 120} value={draft[key]} onChange={e => onChange({ [key]: e.target.value })} />{errors[key] && <span id={id+key} className="field-warning" role="alert">{errors[key]}</span>}</label>)}</div>}
  </section>;
}
