"use client";
import { useRef, useState } from "react";
import { dailyCareCategories, validateDailyCare } from "./dailyCare";
import type { AppRecordInput } from "./part2Model";
import type { CareAppService } from "./part2Service";

export type VoiceDraft = { id:string; input:AppRecordInput };
export const noteCategory = (category:string) => category!=="medication"&&category!=="vital_sign";

export function VoiceDraftReview({drafts,profile,service,onChange,onDone}:{drafts:VoiceDraft[];profile:string;service:CareAppService;onChange:(drafts:VoiceDraft[])=>void;onDone:(count:number)=>void}){
  const [confirmed,setConfirmed]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState("");
  const lock=useRef(false);
  const edit=(id:string,patch:Partial<AppRecordInput>)=>{
    onChange(drafts.map(draft=>draft.id===id?{...draft,input:{...draft.input,...patch}}:draft));
    setConfirmed(false);
  };
  return <form className="anx-panel care-profile-form" onSubmit={async event=>{
    event.preventDefault();
    if(lock.current||!confirmed||!drafts.length)return;
    const invalid=drafts.map(({input})=>noteCategory(input.category)?validateDailyCare(input):"用藥與量測須在各自的管理頁處理。").find(Boolean);
    if(invalid){setError(invalid);return;}
    lock.current=true;setSaving(true);setError("");
    let remaining=drafts;
    try{
      for(const draft of drafts){
        await service.saveRecord(profile,draft.input,draft.id);
        remaining=remaining.filter(other=>other.id!==draft.id);
      }
      onDone(drafts.length);
    }catch(err){
      onChange(remaining);setConfirmed(false);
      setError(err instanceof Error?err.message:"部分草稿未儲存，剩餘內容已保留。");
    }finally{lock.current=false;setSaving(false);}
  }}>
    <h2>確認照護筆記草稿</h2>
    {service.mode==="demo"&&<p className="anx-form-help">展示資料，僅存於此瀏覽器的測試空間。</p>}
    {drafts.map(({id,input},i)=><fieldset key={id} disabled={saving} className="anx-voice-draft">
      <legend>第 {i+1} 筆</legend>
      <label className="care-field"><span>分類</span><select value={input.category} onChange={event=>edit(id,{category:event.target.value as AppRecordInput["category"]})}>{Object.entries(dailyCareCategories).filter(([category])=>noteCategory(category)).map(([category,label])=><option value={category} key={category}>{label}</option>)}</select></label>
      <label className="care-field"><span>紀錄內容</span><textarea required rows={2} maxLength={4000} value={input.notes} onChange={event=>edit(id,{notes:event.target.value})}/></label>
    </fieldset>)}
    <label className="anx-confirm-label"><input type="checkbox" checked={confirmed} disabled={saving} onChange={event=>setConfirmed(event.target.checked)}/>我已確認分類與內容。</label>
    {error&&<p role="alert" className="care-notice care-notice-error">{error}</p>}
    <div className="care-form-actions"><button type="button" className="care-button care-button-secondary" disabled={saving} onClick={()=>onChange([])}>捨棄未儲存草稿</button><button type="submit" className="care-button" disabled={saving||!confirmed}>{saving?"儲存中…":"確認並儲存紀錄"}</button></div>
  </form>;
}
