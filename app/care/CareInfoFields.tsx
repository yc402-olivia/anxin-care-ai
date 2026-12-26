"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { indexDrugs, normalizeDrug, suggestDrugs } from "./drugSuggestions";
import { commonConditions } from "./profiles";
import { medicationNameLimit } from "./creation";
import type { AccountContact, AllergyStatus, CreationDraft, CreationErrors } from "./creation";

let catalog:Promise<ReturnType<typeof indexDrugs>> | undefined;
function loadCatalog(){
  return catalog ??= fetch(new URL("./drug-catalog.json",import.meta.url))
    .then(response=>{
      if(!response.ok)throw new Error("Drug catalog unavailable");
      return response.json();
    }).then(data=>indexDrugs(data.rows))
    .catch(error=>{catalog=undefined;throw error;});
}

function EntryInput({ drugs, issue, label, placeholder, onAdd, onPending, addLabel = "加入過敏藥物" }: { drugs?:string[]; issue?:string; label: string; placeholder?: string; onAdd: (value: string) => boolean; onPending?: (value: string) => void; addLabel?: string }) {
  const issueId=useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [query,setQuery]=useState("");
  const [active,setActive]=useState(-1);
  const [searching,setSearching]=useState(false);
  const [composing,setComposing]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const listId=issueId+"-options";
  useEffect(()=>{
    if(!drugs || !searching || composing || !value)return;
    const timer=setTimeout(()=>setQuery(value),120);
    return ()=>clearTimeout(timer);
  },[value,searching,composing,!!drugs]);
  const [index,setIndex]=useState<ReturnType<typeof indexDrugs>>();
  const [unavailable,setUnavailable]=useState(false);
  const enabled=!!drugs;
  const limit=enabled?medicationNameLimit:80;
  useEffect(()=>{
    if(!enabled || index)return;
    let live=true;
    loadCatalog().then(data=>{
      if(live){setActive(-1);setIndex(data);setUnavailable(false);}
    },()=>{if(live)setUnavailable(true);});
    return ()=>{live=false;};
  },[enabled,index,searching]);
  const results=useMemo(()=>drugs && searching && !composing && query===value
    ?suggestDrugs(value,drugs,index):[],[drugs,searching,composing,query,value,index]);
  useEffect(()=>{
    if(active>=0)document.getElementById(listId+"-"+active)?.scrollIntoView({block:"nearest"});
  },[listId,active]);
  const open=results.length>0;
  function close(){setSearching(false);setActive(-1);setQuery("");}
  function add(text=value) {
    const clean = text.trim();
    close();
    if(drugs?.some(item=>normalizeDrug(item)===normalizeDrug(clean))){
      setError("這項藥物已加入。");return;
    }
    if (!clean || clean.length > limit) { setError(`請輸入 1–${limit} 字的名稱。`); return; }
    if (!onAdd(clean)) { setError("最多可加入 30 項。"); return; }
    setValue(""); setError(""); onPending?.("");
  }
  return <>
    <div className="care-inline-entry">
      <label className="care-field">
        <span>{label}</span>
        <input ref={input} role={drugs?"combobox":undefined} autoComplete={drugs?"off":undefined}
          aria-autocomplete={drugs?"list":undefined} aria-expanded={drugs?open:undefined}
          aria-controls={open?listId:undefined} aria-activedescendant={results[active]?listId+"-"+active:undefined}
          onFocus={()=>{if(value && !issue)setSearching(true);}} onBlur={close}
          onCompositionStart={()=>setComposing(true)} onCompositionEnd={e=>{
            const text=e.currentTarget.value;
            setComposing(false);setActive(-1);setValue(text);setSearching(true);onPending?.(text);
          }}
          aria-invalid={!!(issue || error)} aria-describedby={issue || error ? issueId:undefined}
          value={value} maxLength={limit} inputMode="text" placeholder={placeholder} enterKeyHint="done"
          onChange={e=>{setActive(-1);setSearching(true);setValue(e.target.value);setError("");onPending?.(e.target.value);}}
          onKeyDown={e=>{
            if(composing || e.nativeEvent.isComposing || e.keyCode===229)return;
            if(open && (e.key==="ArrowDown" || e.key==="ArrowUp")){
              e.preventDefault();
              setActive(e.key==="ArrowDown"?(active+1)%results.length:active<=0?results.length-1:active-1);
            } else if(open && e.key==="Escape"){
              e.preventDefault();e.stopPropagation();close();
            } else if(e.key==="Enter"){
              e.preventDefault();
              if(value.trim())add(results[active]?.name ?? value);
            }
          }}/>
      </label>
      <button type="button" className="entry-action" aria-label={addLabel} title={addLabel}
        disabled={!value.trim()} onMouseDown={e=>e.preventDefault()} onClick={()=>add()}><Plus size={21} strokeWidth={1.6} aria-hidden/></button>
    </div>
    {enabled && searching && value && !index && <small role="status">{unavailable?"藥名清單暫時無法載入，可手動加入。":"正在載入藥名…"}</small>}
    {open && <ul key={query} className="drug-suggestions" role="listbox" id={listId} aria-label="藥名建議">
      {results.map(({name,match,detail,start,length},i)=>
        <li key={name} id={listId+"-"+i} role="option" aria-selected={active===i}
          onMouseDown={e=>e.preventDefault()} onClick={()=>{add(name);input.current?.focus({preventScroll:true});}}>
          <span>{match.slice(0,start)}<mark>{match.slice(start,start+length)}</mark>{match.slice(start+length)}</span>
          {detail && <span>{detail}</span>}
        </li>)}
    </ul>}
    {(issue || error) && <span id={issueId} className="field-warning" role="alert">{error || issue}</span>}
  </>;
}

// Remove from the form immediately. Keep only the outgoing row during its exit animation.
function AllergyList({entries,onEntries}:{entries:string[];onEntries:(next:string[])=>void}) {
  const [rows,setRows]=useState(entries);
  useEffect(()=>{
    if(!rows.some(item=>!entries.includes(item))) {
      setRows(entries);
      return;
    }
    const timer=setTimeout(()=>setRows(entries),matchMedia("(prefers-reduced-motion: reduce)").matches?0:250);
    return ()=>clearTimeout(timer);
  },[entries,rows]);
  const visible=[...rows,...entries.filter(item=>!rows.includes(item))];
  if(!visible.length)return null;
  return <ul className="allergy-list" aria-label="已加入的過敏藥物" aria-live="polite">
    {visible.map(item=>{
      const removed=!entries.includes(item);
      return <li key={item} aria-hidden={removed}>
        <div><div className="allergy-row">
          <span>{item}</span>
          <button type="button" className="entry-action" aria-label={`移除過敏藥物：${item}`} disabled={removed}
            onClick={()=>onEntries(entries.filter(a=>a!==item))}><X size={17} strokeWidth={1.6} aria-hidden/></button>
        </div></div>
      </li>;
    })}
  </ul>;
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
      {pending.trim() && <p className="care-muted care-small">填寫後請按「＋」，或取消勾選「其他」暫不加入。</p>}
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
      <EntryInput drugs={entries} issue={errors.drug} label="已知過敏藥物" placeholder="輸入中文或英文藥名" onPending={onPending} onAdd={item => { if (entries.includes(item)) return true; if (entries.length >= 30) return false; onEntries([...entries, item]); return true; }} />
      <AllergyList entries={entries} onEntries={onEntries}/>
    </div>
    {status !== "known" && entries.length > 0 && <p className="care-muted">原有藥物名稱仍保留，切回「有已知藥物過敏」可查看。</p>}
    {onConfirm && <label className="care-confirm-allergy"><input type="checkbox" required={required} aria-invalid={!!errors.confirm} aria-describedby={errors.confirm?id+"-confirm":undefined} checked={confirmed || false} onChange={e => onConfirm(e.target.checked)} /><span>已確認上述藥物過敏情況</span></label>}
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
