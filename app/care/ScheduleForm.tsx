"use client";
import { useEffect, useRef, useState } from "react";
import { AppIcon } from "./AppDesign";
import { weekdays } from "./arrangements";
import { detailFields, normalizeSchedule, scheduleCategories, scheduleTypes, validateSchedule, type CareSchedule, type ScheduleAssignee, type ScheduleInput, type ScheduleType } from "./scheduleModel";
import type { CareAppService } from "./part2Service";
import { mayManageSchedule, ownedScheduleTypes, scheduleOwner, type ScheduleOwner } from "./careOwnership";
/** One form implementation with category-owned capabilities. */
export function ScheduleForm({service,profile,day,existing,saving,error,onSave,onClose,owner,unified=false}:{unified?:boolean;service:CareAppService;profile:string;day:string;existing:CareSchedule|null;saving:boolean;error:string;onSave:(input:ScheduleInput,id:string,version?:number,active?:boolean)=>void;onClose:()=>void;owner:ScheduleOwner}) {
 const initial=existing?normalizeSchedule(existing):null,id=useRef(existing?.id||crypto.randomUUID());
 const types:ScheduleType[]=unified?["medication","daily_care","measurement","rehabilitation","appointment"]:ownedScheduleTypes(owner).filter(type=>type!=="family_activity"&&type!=="other");
 const [kind,setKind]=useState<ScheduleType|null>(initial?.schedule_type||(types.length===1?types[0]:null)),[recurrence,setRecurrence]=useState(initial?.recurrence_type||(owner==="medication"?"daily":"once")),[reminder,setReminder]=useState(initial?.reminder_settings.enabled||false),[validation,setValidation]=useState("");
 const [members,setMembers]=useState<ScheduleAssignee[]>([]),[memberStatus,setMemberStatus]=useState("loading"),[retry,setRetry]=useState(0);
 const stepHeading=useRef<HTMLElement>(null),kindChanged=useRef(false);
 useEffect(()=>{
  if(!kindChanged.current)return;
  kindChanged.current=false;
  stepHeading.current?.closest(".care-dialog-body")?.scrollTo({top:0});
  stepHeading.current?.focus({preventScroll:true});
 },[kind]);
 useEffect(()=>{let active=true;void service.scheduleAssignees(profile).then(rows=>{if(active){setMembers(rows);setMemberStatus("ready");}}).catch(()=>{if(active)setMemberStatus("error");});return()=>{active=false;};},[service,profile,retry]);
 if(!kind)return <div className="anx-schedule-type-picker" ref={node=>{stepHeading.current=node;}} tabIndex={-1} aria-label="選擇照護安排類型">{types.map(type=><button type="button" className="anx-row-card" key={type} onClick={()=>{kindChanged.current=true;setKind(type);setRecurrence(type==="medication"?"daily":"once");}}><AppIcon name={type==="medication"?"pill":type==="appointment"?"calendar":type==="measurement"?"heart":type==="rehabilitation"?"walk":"records"}/><strong>{scheduleTypes[type]}</strong><AppIcon name="arrow"/></button>)}</div>;
 if(!mayManageSchedule(unified?scheduleOwner(kind):owner,kind))return <p role="alert">請在此項目的所屬分類管理資料。</p>;
 return <form className="care-profile-form" noValidate onSubmit={e=>{
  e.preventDefault();if(saving)return;const fields=new FormData(e.currentTarget),date=String(fields.get("date")||""),details=Object.fromEntries(detailFields[kind].map(f=>[f.key,String(fields.get(f.key)||"").trim()]));
  if(scheduleOwner(kind)==="calendar"&&fields.get("end_next_day")==="on")details.end_next_day="true";
  const input:ScheduleInput={title:kind==="medication"?`${details.medication_name}用藥安排`:kind==="appointment"?`${details.hospital} ${details.department}回診`:String(fields.get("title")||""),description:String(fields.get("description")||""),category:scheduleCategories[kind],scheduled_time:String(fields.get("time")||"")||null,end_time:String(fields.get("end")||"")||null,time_zone:"Asia/Taipei",recurrence_type:recurrence,recurrence_days:recurrence==="weekly"?fields.getAll("weekday").map(Number):[],scheduled_date:recurrence==="once"?date:null,effective_from:date,effective_until:recurrence==="once"?date:String(fields.get("until")||"")||null,requires_confirmation:fields.get("confirmation")==="on",schedule_type:kind,details,reminder_settings:{enabled:reminder,minutes_before:reminder?Number(fields.get("minutes")):0},assigned_members:fields.getAll("assignees").map(String)};
  const problem=validateSchedule(input)||(kind==="medication"&&fields.get("medical_ack")!=="on"?"請確認藥名、劑量與時間均依原醫囑填寫。":null);setValidation(problem||"");if(!problem)onSave(input,id.current,existing?.version||(existing?1:undefined),fields.get("active")!=="off");
 }}>
 <div className="anx-panel-heading"><h3 tabIndex={-1} ref={node=>{stepHeading.current=node;}}>{scheduleTypes[kind]}</h3>{!existing&&types.length>1&&<button type="button" className="care-text-button" disabled={saving} onClick={()=>{kindChanged.current=true;setKind(null);setValidation("");}}>更換類型</button>}</div>
 {existing&&<p className="care-notice">修改或暫停從明日起生效，不改今天與過去的排程及回報。</p>}
 <fieldset disabled={saving}>
 {kind!=="medication"&&kind!=="appointment"&&<label className="care-field"><span>{kind==="family_activity"?"活動名稱":"安排名稱"} *</span><input name="title" required maxLength={120} defaultValue={initial?.title||""}/></label>}
 {detailFields[kind].map(field=><label key={field.key} className="care-field"><span>{field.label}{field.required?" *":""}</span><input name={field.key} required={field.required} maxLength={300} defaultValue={initial?.details[field.key]||""} placeholder={field.key==="dosage"?"照處方填寫，例如 0.5 mg、0.25 mL":kind==="medication"?"依原醫囑填寫":undefined}/>{field.key==="dosage"&&<small>保留原處方的數值與單位；系統不判定劑量是否安全。</small>}</label>)}
 <label className="care-field"><span>重複週期</span><select value={recurrence} onChange={e=>setRecurrence(e.target.value as typeof recurrence)}><option value="once">僅此一次</option><option value="daily">每天</option><option value="weekly">每週指定日</option></select></label>
 {recurrence==="weekly"&&<fieldset className="care-weekday-picker"><legend>每週哪幾天？ *</legend>{weekdays.map((label,index)=><label key={index}><input type="checkbox" name="weekday" value={index} defaultChecked={initial?.recurrence_days.includes(index)}/><span>週{label}</span></label>)}</fieldset>}
 <div className="care-form-grid"><label className="care-field"><span>{recurrence==="once"?"日期 *":"開始日期 *"}</span><input type="date" name="date" required min="1800-01-01" max="9998-12-31" defaultValue={initial?.effective_from||day}/></label>{recurrence!=="once"&&<label className="care-field"><span>重複結束日期（選填）</span><input type="date" name="until" min="1800-01-01" max="9998-12-31" defaultValue={initial?.effective_until||""}/></label>}</div>
 <div className="care-form-grid"><label className="care-field"><span>{kind==="medication"?"服藥時間":kind==="appointment"?"預約時間":"開始時間"}{["medication","appointment","family_activity"].includes(kind)?" *":"（選填）"}</span><input name="time" type="time" step={60} defaultValue={initial?.scheduled_time||""}/></label><label className="care-field"><span>結束時間（選填）</span><input name="end" type="time" step={60} defaultValue={initial?.end_time||""}/></label></div>
 {scheduleOwner(kind)==="calendar"&&<label className="anx-confirm-label"><input name="end_next_day" type="checkbox" defaultChecked={initial?.details.end_next_day==="true"}/>隔天結束（台灣時間）</label>}
 <label className="care-field"><span>說明（選填）</span><textarea name="description" rows={3} maxLength={2000} defaultValue={initial?.description||""}/></label>
 <details className="family-disclosure"><summary>更多設定</summary>
 <fieldset className="anx-schedule-assignees"><legend>負責人（可複選、選填）</legend>{memberStatus==="loading"?<p role="status">讀取已授權成員中…</p>:memberStatus==="error"?<p role="alert">無法讀取成員，仍可不指定負責人儲存。<button type="button" className="care-text-button" onClick={()=>{setMemberStatus("loading");setRetry(x=>x+1);}}>重新讀取成員</button></p>:!members.length?<p>尚無可指派的成員。</p>:members.map(member=><label className="care-confirm-allergy" key={member.user_id}><input type="checkbox" name="assignees" value={member.user_id} defaultChecked={initial?.assigned_members.includes(member.user_id)}/><span>{member.name}</span></label>)}{initial?.assigned_members.some(id=>!members.some(m=>m.user_id===id))&&memberStatus==="ready"&&<p className="anx-form-help">已失效的原負責人不再提供選擇；儲存將清除其指派，不會恢復權限。</p>}</fieldset>
 <label className="care-confirm-allergy"><input type="checkbox" checked={reminder} onChange={e=>setReminder(e.target.checked)}/><span>啟用 App 內提醒</span></label>
 {reminder&&<label className="care-field"><span>提醒時間</span><select name="minutes" defaultValue={initial?.reminder_settings.minutes_before||0}>{[0,5,10,15,30,60].map(n=><option value={n} key={n}>{n?`提前 ${n} 分鐘`:"開始時"}</option>)}</select></label>}
 <p className="anx-form-help">只在開啟本 App 的安排頁顯示即將開始提示；不會發送系統推播、簡訊或 Email。</p>
 </details>
 <label className="care-confirm-allergy"><input type="checkbox" name="confirmation" defaultChecked={initial?.requires_confirmation ?? kind==="medication"}/><span>{kind==="medication"?"需要回報是否服用":"需要完成回報"}</span></label>
 {existing&&<label className="care-field"><span>明日起的安排狀態</span><select name="active" defaultValue={existing.is_active?"on":"off"}><option value="on">啟用</option><option value="off">暫停</option></select></label>}
 {kind==="medication"&&<label className="care-confirm-allergy"><input type="checkbox" name="medical_ack"/><span>藥名、劑量、方式與時間均依醫療人員原指示填寫；不變更處方。</span></label>}
 </fieldset>{(validation||error)&&<p role="alert" className="care-notice care-notice-error">{validation||error}</p>}<div className="care-form-actions"><button type="button" className="care-button care-button-secondary" disabled={saving} onClick={onClose}>取消</button><button type="submit" className="care-button" disabled={saving}>{saving?"儲存中…":"儲存照護安排"}</button></div></form>;
}
