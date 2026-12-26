"use client";
import { useEffect, useRef, useState } from "react";
import { AppIcon, DemoLabel } from "./AppDesign";
import { CareDialog } from "./components";
import { dailyCareCategories, validateDailyCare } from "./dailyCare";
import { displayDay, fromTaipeiInput, localTimestamp, recordGroups, shiftDay, taipeiDay, type AppRecord, type AppRecordInput, type RecordGroup, type RecordRevision, type SpaceContext } from "./part2Model";
import type { CareAppService } from "./part2Service";
import { ScheduleReportRecords } from "./ScheduleReportRecords";
import { VoiceDraftReview, noteCategory, type VoiceDraft } from "./VoiceDraftReview";
import { careHref, writeCareRoute } from "./careRoute";
import { HealthRecordHistory } from "./HealthRecordHistory";
export function RecordDatePicker({ day, onChange }: { day: string; onChange: (day: string) => void }) {
  return <div className="anx-date-picker"><button type="button" className="anx-icon-button" aria-label="上一天" disabled={day<="1800-01-01"} onClick={()=>onChange(shiftDay(day,-1))}><AppIcon name="back" /></button><label><span>{displayDay(day)}</span><input type="date" aria-label="照護紀錄日期" value={day} min="1800-01-01" max={taipeiDay()} onChange={e=>{if(e.target.value && e.target.validity.valid)onChange(e.target.value);}} /></label><button type="button" className="anx-icon-button" aria-label="下一天" disabled={day>=taipeiDay()} onClick={()=>onChange(shiftDay(day,1))}><AppIcon name="arrow" /></button></div>;
}
export function RecordEditor({ record, group, day, service, profile, onSaved, onClose, onBusy, options }: { options?:readonly (readonly [AppRecordInput["category"],string])[]; onBusy?:(saving:boolean)=>void; record: AppRecord | null; group: RecordGroup; day: string; service: CareAppService; profile: string; onSaved: ()=>void; onClose: ()=>void }) {
  const id=useRef(record?.id || crypto.randomUUID()), lock=useRef(false);
  const [saving,setSaving]=useState(false), [error,setError]=useState("");
  return <form className="care-profile-form" noValidate onSubmit={async e=>{
    e.preventDefault();if(lock.current)return;const fields=new FormData(e.currentTarget);
    const time=String(fields.get("time")||"");let iso:string|null=null;
    try {iso=time ? fromTaipeiInput(time) : null;} catch {setError("請輸入有效的紀錄時間。");return;}
    const selected=options?.[Number(fields.get("category"))];
    const notes=String(fields.get("notes")||"").trim();
    const input:AppRecordInput={record_date:time?time.slice(0,10):day,category:selected?.[0] ?? String(fields.get("category")) as AppRecordInput["category"],notes:notes && selected && selected[1]!==dailyCareCategories[selected[0]] ? selected[1]+"："+notes : notes,event_time:iso,source:record?.source||"manual"};
    const problem=noteCategory(input.category)?validateDailyCare(input):"用藥與量測須在各自的管理頁處理。";if(problem){setError(problem);return;}
    lock.current=true;setSaving(true);onBusy?.(true);setError("");
    try{await service.saveRecord(profile,input,id.current,record?.version);onSaved();}catch(err){setError(err instanceof Error?err.message:"儲存失敗，內容仍保留。");}finally{lock.current=false;setSaving(false);onBusy?.(false);}
  }}><p className="anx-form-help">只記錄觀察，不自動推測藥名、劑量或診斷。修改會保留歷史。</p><fieldset disabled={saving}>
    <label className="care-field"><span>紀錄類型</span><select name="category" defaultValue={options?"0":record?.category || recordGroups[group].categories[0]}>{options?options.map(([,label],i)=><option key={label} value={i}>{label}</option>):recordGroups[group].categories.filter(noteCategory).map(category=><option key={category} value={category}>{dailyCareCategories[category]}</option>)}</select></label>
    <label className="care-field"><span>紀錄時間{record ? "（未記錄可留空）" : ""}</span><input name="time" type="datetime-local" max={localTimestamp()} defaultValue={record ? record.event_time ? localTimestamp(new Date(record.event_time)) : "" : `${day}T${localTimestamp().slice(11)}`} /></label>
    <label className="care-field"><span>紀錄內容 *</span><textarea name="notes" required maxLength={4000} rows={5} defaultValue={record?.notes || ""} /></label>
  </fieldset>{error&&<p role="alert" className="care-notice care-notice-error">{error}</p>}<div className="care-form-actions"><button type="button" className="care-button care-button-secondary" disabled={saving} onClick={onClose}>取消</button><button type="submit" className="care-button" disabled={saving}>{saving?"儲存中…":"儲存紀錄"}</button></div></form>;
}
export function CareRecordsPage({noteRevision=0,service,profile,context,onAll,initialGroup=null,initialDay,initialItem,drafts,onDrafts}:{noteRevision?:number;service:CareAppService;profile:string;context:SpaceContext|null;onAll:()=>void;initialGroup?:RecordGroup|null;initialDay?:string;initialItem?:string;drafts:VoiceDraft[];onDrafts:(drafts:VoiceDraft[])=>void}) {
  const [day,setDay]=useState(()=>initialDay&&initialDay<=taipeiDay()?initialDay:taipeiDay()), [group,setGroup]=useState<RecordGroup|null>(initialGroup), [rows,setRows]=useState<AppRecord[]>([]), [status,setStatus]=useState("loading"), [error,setError]=useState(""), [reload,setReload]=useState(0);
  const [target,setTarget]=useState(initialItem);
  const selection=(date:string,next:RecordGroup|null)=>{setStatus("loading");setError("");setRows([]);setMore(false);setDay(date);setGroup(next);setTarget(undefined);setNotice("");writeCareRoute({view:"records",space:profile,date,group:next||undefined},true);};
  const [editor,setEditor]=useState<AppRecord|"new"|null>(null),[history,setHistory]=useState<RecordRevision[]|null>(null),[historyLoading,setHistoryLoading]=useState(false),[historyError,setHistoryError]=useState(""),[more,setMore]=useState(false),[paging,setPaging]=useState(false),[notice,setNotice]=useState("");
  const queryVersion=useRef(0);
  useEffect(()=>{const version=++queryVersion.current;if(!group)return;void service.records(profile,day,group).then(data=>{if(version===queryVersion.current){setError("");setRows(data);setMore(data.length===20);setStatus("ready");}}).catch(err=>{if(version===queryVersion.current){setError(err instanceof Error?err.message:"讀取失敗。");setStatus("error");}});return()=>{queryVersion.current=version+1;};},[service,profile,day,group,reload,noteRevision]);
  const targetRef=useRef<HTMLLIElement>(null);
  useEffect(()=>{if(status==="ready"&&targetRef.current){targetRef.current.focus({preventScroll:true});targetRef.current.scrollIntoView({block:"nearest"});}},[status,target,rows]);
  const canEdit=(row:AppRecord)=>noteCategory(row.category)&&Boolean(context?.can_manage || context?.user_id===row.created_by && context?.can_contribute);
  return <section className="anx-records-page" aria-label="照護紀錄分類">
    <RecordDatePicker day={day} onChange={date=>selection(date,group)} />{service.mode==="demo"&&<DemoLabel />}
    {drafts.length>0&&context?.can_contribute&&<VoiceDraftReview drafts={drafts} profile={profile} service={service} onChange={onDrafts} onDone={count=>{onDrafts([]);setNotice(`已儲存 ${count} 筆照護筆記。`);setReload(x=>x+1);}}/>}
    {notice&&<p role="status" className="care-notice">{notice}</p>}
    {!group ? <><h2 className="anx-section-label">紀錄分類</h2><div className="anx-category-list">{(Object.keys(recordGroups) as RecordGroup[]).map(key=><button className="anx-row-card" data-category={key} type="button" key={key} onClick={()=>selection(day,key)}><span className="anx-category-symbol"><AppIcon name={recordGroups[key].icon} className={`anx-category-${recordGroups[key].color}`} /></span><strong>{recordGroups[key].label}</strong><AppIcon name="arrow" /></button>)}</div></> : <>
      <div className="anx-list-heading"><button type="button" className="care-text-button" onClick={onAll}>全部紀錄</button><h2>{recordGroups[group].label}</h2></div>
      {group==="medication"?<a className="anx-soft-button" href={careHref({view:"medication",space:profile,date:day})}>前往用藥管理</a>:<button type="button" className="anx-soft-button" disabled={!context?.can_contribute} onClick={()=>setEditor("new")}><AppIcon name="plus" />新增照護筆記</button>}
      {status==="loading"&&<p role="status">讀取紀錄中…</p>}{error&&<div role="alert" className="care-notice care-notice-error"><p>{error}</p><button type="button" className="care-text-button" onClick={()=>{setError("");setStatus("loading");setReload(x=>x+1);}}>重新讀取</button></div>}
      {status==="ready"&&target&&!rows.some(row=>row.id===target)&&<p role="status">目前清單沒有顯示這筆紀錄。{more?"可載入更多查看。":"請確認日期或存取權限。"}</p>}
      {group==="body"&&<a className="care-text-button" href={careHref({view:"health",space:profile})}>前往健康量測</a>}
      {status==="ready"&&!rows.length&&<p className="anx-empty-copy">這一天尚無{recordGroups[group].label}。沒有紀錄不代表沒有執行照護。</p>}
      <ol className="anx-record-list">{rows.map(row=><li key={row.id} className="anx-panel" ref={row.id===target?targetRef:undefined} data-schedule-target={row.id===target?true:undefined} tabIndex={row.id===target?-1:undefined}><div className="anx-panel-heading"><h3>{dailyCareCategories[row.category]}</h3><span className="anx-source">{row.source==="voice"?service.mode==="demo"?"Demo 語音":"語音整理":"手動紀錄"}</span></div><time dateTime={row.event_time || row.record_date}>{row.event_time ? new Date(row.event_time).toLocaleString("zh-TW",{timeZone:"Asia/Taipei",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"}) : `${row.record_date} · 時間未記錄`}</time><p className="care-note-text">{row.notes}</p><small>建立者：{row.created_by===context?.user_id?"我":row.created_by} · 版本 {row.version}</small>{canEdit(row)&&<div className="anx-record-actions"><button type="button" className="care-text-button" onClick={()=>setEditor(row)}>編輯紀錄</button><button type="button" className="care-text-button" onClick={async()=>{setHistory([]);setHistoryLoading(true);setHistoryError("");try{setHistory(await service.history(row.id));}catch(err){setHistoryError(err instanceof Error?err.message:"無法讀取歷史。");}finally{setHistoryLoading(false);}}}>修改歷史</button></div>}</li>)}</ol>
      {more&&<button type="button" className="care-text-button" disabled={paging} onClick={async()=>{const version=queryVersion.current;setPaging(true);try{const data=await service.records(profile,day,group,rows.length);if(version===queryVersion.current){setRows(old=>[...old,...data.filter(r=>!old.some(o=>o.id===r.id))]);setMore(data.length===20);}}catch(err){if(version===queryVersion.current)setError(err instanceof Error?err.message:"讀取失敗。");}finally{setPaging(false);}}}>{paging?"讀取中…":"載入更多"}</button>}
    </>}
    {(!group||group==="medication")&&<ScheduleReportRecords service={service} profile={profile} day={day} medicationOnly={group==="medication"}/>}
    {(!group||group==="body")&&<HealthRecordHistory key={`${profile}:${day}:${group||"all"}`} service={service} profile={profile} day={day}/>}
    {editor&&group&&<CareDialog title={editor==="new"?"新增照護紀錄":"編輯照護紀錄"} closeLabel="關閉紀錄表單" onClose={()=>setEditor(null)}><RecordEditor record={editor==="new"?null:editor} group={group} day={day} service={service} profile={profile} onClose={()=>setEditor(null)} onSaved={()=>{setEditor(null);setNotice("紀錄已儲存。");setReload(x=>x+1);}} /></CareDialog>}
    {history&&<CareDialog title="紀錄修改歷史" closeLabel="關閉歷史" onClose={()=>setHistory(null)}>{historyLoading?<p role="status">讀取中…</p>:historyError?<p role="alert">{historyError}</p>:!history.length?<p>目前沒有可顯示的修改歷史。</p>:<ol className="anx-record-list">{history.map(row=><li key={row.id} className="anx-panel"><time>{new Date(row.occurred_at).toLocaleString("zh-TW",{timeZone:"Asia/Taipei"})}</time><p>{row.action==="INSERT"?"建立":"修改"}紀錄</p>{row.before_data&&<p className="care-note-text">修改前：{row.before_data.notes}</p>}<p className="care-note-text">修改後：{row.after_data?.notes}</p></li>)}</ol>}</CareDialog>}
  </section>;
}
