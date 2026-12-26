"use client";
import { HelpHint } from "./CareGuide";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { DashboardAppointment, DashboardPriority, DashboardStat } from "./DashboardPanels";
import { mayManageSchedule, newScheduleLabels, ownerLabels, scheduleOwner, type ScheduleOwner } from "./careOwnership";
import { careHref, writeCareRoute, type CalendarRange } from "./careRoute";
import { AppIcon, DemoLabel } from "./AppDesign";
import { CareDialog } from "./components";
import { arrangementStatus, type ReportStatus } from "./arrangements";
import { displayDay, taipeiDay, type SpaceContext } from "./part2Model";
import { detailFields, filterScheduleDay, isValidActualTime, nextAppointment, normalizeSchedule, reminderDue, scheduleFilters, scheduleOccurrences, scheduleTypes, summarizeCareDay, type CareSchedule, type ScheduleFilter, type ScheduleInput, type ScheduleOccurrence, type ScheduleReport } from "./scheduleModel";
import { ScheduleForm } from "./ScheduleForm";
import { CalendarPage } from "./CalendarPage";
import { ScheduleReportTimes } from "./ScheduleReportTimes";
import type { CareAppService } from "./part2Service";

export function CareSchedulePage({mode,service,profile,context,initialDay,initialTarget,initialFilter="all",initialRange="month",homePanels,quickReport,onDismiss,reportRevision=0}: {
 mode:ScheduleOwner|"home";
 quickReport?:()=>void; onDismiss?:()=>void; reportRevision?:number;
 service:CareAppService;
 profile:string;
 context:SpaceContext|null;
 initialDay?:string;
 initialTarget?:string;
 initialFilter?:ScheduleFilter;
 initialRange?:CalendarRange;
 homePanels?:{healthStat:ReactNode;health:ReactNode;trend:ReactNode};
}) {
 const [day,setDay]=useState(()=>initialDay||taipeiDay()),[rows,setRows]=useState<CareSchedule[]>([]),[reports,setReports]=useState<ScheduleReport[]>([]),[state,setState]=useState("loading"),[reload,setReload]=useState(0),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [editor,setEditor]=useState<CareSchedule|"new"|null>(null),[editingReport,setReport]=useState<ScheduleOccurrence|null>(null),[saving,setSaving]=useState(false),[formError,setFormError]=useState(""),[now,setNow]=useState(()=>new Date());
 const reportDirty=useRef(false),scheduleDirty=useRef(false);
 const lock=useRef(false),ids=useRef(new Map<string,string>());
 const [memberNames,setMemberNames]=useState<Record<string,string>>({});
 const [reportStatus,setReportStatus]=useState<ReportStatus|"">("");
 const [rulesLoaded,setRulesLoaded]=useState(false);
 const [target,setTarget]=useState(initialTarget);
 const [filter,setFilter]=useState<ScheduleFilter>(initialFilter);
 const [range,setRange]=useState<CalendarRange>(initialRange);
 const targetCard=useRef<HTMLLIElement>(null);
 const focusedTarget=useRef<string | undefined>(undefined);
 const heading=useRef<HTMLHeadingElement>(null);
 const feedback=useRef<HTMLParagraphElement>(null),focusFeedback=useRef(false);
 useEffect(()=>{
  if(editingReport||!focusFeedback.current||!feedback.current)return;
  const frame=window.requestAnimationFrame(()=>{feedback.current?.focus();focusFeedback.current=false;});
  return()=>window.cancelAnimationFrame(frame);
 },[editingReport,notice]);
 function changeDay(value:string) {
  if(value===day)return;
  setState("loading");setDay(value);
  setTarget(undefined);
  setNotice("");
  if(mode!=="home")writeCareRoute({view:mode,space:profile,date:value,filter,range},true);
 }
 function changeRange(value:CalendarRange) {
  if(mode!=="calendar"||range===value)return;
  setRange(value);
  writeCareRoute({view:mode,space:profile,date:day,filter,range:value,item:target?.split(":")[0]},true);
 }
 function retryRead() {
  heading.current?.focus({preventScroll:true});
  setState("loading");setReload(value=>value+1);
 }
 useEffect(()=>{
  if(state!=="ready"||!target||focusedTarget.current===target||!targetCard.current)return;
  const card=targetCard.current;
  const frame=window.requestAnimationFrame(()=>{
   focusedTarget.current=target;
   card.focus({preventScroll:true});
   card.scrollIntoView({block:"nearest"});
  });
  return()=>window.cancelAnimationFrame(frame);
 },[state,target]);
 function openReport(item:ScheduleOccurrence) {
  setFormError("");
  reportDirty.current=false;
  setReportStatus("");
  setReport(item);
 }
 useEffect(()=>{const tick=()=>{const clock=new Date();setNow(clock);if(mode==="home")setDay(taipeiDay(clock));},timer=window.setInterval(tick,30000);window.addEventListener("focus",tick);return()=>{window.clearInterval(timer);window.removeEventListener("focus",tick);};},[mode]);
 useEffect(()=>{let active=true;void Promise.all([service.schedules(profile),service.scheduleReports(profile,day,day),context?.can_contribute?service.scheduleAssignees(profile).catch(()=>[]):Promise.resolve([])]).then(([a,b,members])=>{if(active){setError("");setRows(a);setRulesLoaded(true);setReports(b);setMemberNames(Object.fromEntries(members.map(m=>[m.user_id,m.name])));setState("ready");}}).catch(err=>{if(active){setError(err instanceof Error?err.message:"無法讀取照護安排。");setState("error");}});return()=>{active=false;};},[service,profile,day,reload,reportRevision,context?.can_contribute]);
 const home=mode==="home";
 const today=taipeiDay(now);

 const unified=mode==="reminders"||mode==="calendar";
 const handles=(type:ScheduleInput["schedule_type"])=>mayManageSchedule(unified||quickReport&&home?scheduleOwner(type):mode,type);
 const occurrences=scheduleOccurrences(rows,day),canWrite=Boolean(context?.can_contribute),canEdit=(row:CareSchedule)=>handles(normalizeSchedule(row).schedule_type)&&canWrite&&(context?.can_manage||(row.created_by||row.user_id)===context?.user_id);
 const allowed=unified?occurrences:occurrences.filter(item=>mayManageSchedule(mode,item.rule.schedule_type));
 const matching=home?[]:filterScheduleDay(allowed,reports,day,filter,context?.user_id);
 const previousReport=(item:ScheduleOccurrence)=>reports.find(row=>row.arrangement_id===item.schedule_id&&row.scheduled_date===item.day);
 const canReport=(item:ScheduleOccurrence)=>{
  const prior=previousReport(item);
  return handles(item.rule.schedule_type)&&canWrite&&item.day===today&&item.rule.requires_confirmation&&(!prior||prior.reported_by===context?.user_id||context?.can_manage);
 };
 const {pending,completed,notDone}=summarizeCareDay(home?occurrences.filter(item=>scheduleOwner(item.rule.schedule_type)==="reminders"):[],reports,day);
 const {latest}=summarizeCareDay(home?occurrences:[],reports,day);
 const taipeiTime=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Taipei",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(now);
 const appointment=home&&state==="ready"&&day===today?nextAppointment(rows,reports,now):undefined;
 async function save(input:ScheduleInput,id:string,version?:number,active=true){
  if(!canWrite||!handles(input.schedule_type)||lock.current)return;lock.current=true;setSaving(true);setFormError("");try{await service.saveSchedule(profile,input,id,version,active);scheduleDirty.current=false;setEditor(null);setNotice(version?"修改已儲存，明日起生效；今天與過去的回報不變。":"照護安排已儲存，只建立一筆資料，兩個入口都可查看。");setState("loading");setReload(x=>x+1);}catch(err){setFormError(err instanceof Error?err.message:"儲存失敗，內容仍保留。");}finally{lock.current=false;setSaving(false);}
 }
 const quickTarget=quickReport&&home&&state==="ready"?occurrences.find(item=>item.key===target):undefined;
 const report=quickTarget&&canReport(quickTarget)?quickTarget:editingReport;
 async function saveReport(status:ReportStatus,notes:string,actualTime?:string|null){
  if(!report||lock.current)return;
  if(report.day!==taipeiDay()||!canReport(report)){
   setFormError("目前無法回報這筆安排，請關閉視窗並重新讀取。");
   return;
  }
  const previous=previousReport(report),key=report.key,id=previous?.id||ids.current.get(key)||crypto.randomUUID();
  ids.current.set(key,id);lock.current=true;setSaving(true);setFormError("");
  try{
   const saved=await service.saveScheduleReport(profile,report.schedule_id,report.day,id,status,notes,previous?.version,actualTime);
   const isSameOccurrence=(row:ScheduleReport)=>row.arrangement_id===saved.arrangement_id&&row.scheduled_date===saved.scheduled_date;
   setReports(current=>current.some(isSameOccurrence)?current.map(row=>isSameOccurrence(row)?saved:row):[...current,saved]);
   focusFeedback.current=true;
   setReport(null);
   setNotice("回報已儲存，可在照護紀錄查看。");quickReport?.();
  }catch(err){setFormError(err instanceof Error?err.message:"回報未儲存，請重試。");}finally{lock.current=false;setSaving(false);}
 }
 function occurrenceCard(item:ScheduleOccurrence){const prior=previousReport(item),source=rows.find(r=>r.id===item.schedule_id)!,owner=scheduleOwner(item.rule.schedule_type);
  return <li className="anx-panel anx-schedule-entry" key={item.key} data-schedule-target={target===item.key?true:undefined} ref={target===item.key?targetCard:undefined} tabIndex={target===item.key?-1:undefined}>{!unified&&owner!==mode&&<a className="anx-entry-link" href={careHref({view:owner,space:profile,date:item.day,item:item.schedule_id,range:undefined})} aria-label={`查看${ownerLabels[owner]}：${item.rule.title}`} />}<div className="anx-schedule-entry-time"><span>排定</span><strong>{(prior?.arrangement_snapshot.scheduled_time??item.rule.scheduled_time)?.slice(0,5)||"未指定"}</strong></div><div className="anx-schedule-entry-main"><div className="anx-panel-heading"><h3>{prior?.arrangement_snapshot.title||item.rule.title}</h3><span className="anx-source">{scheduleTypes[item.rule.schedule_type]}</span></div>{!prior&&<p>排定時間：{item.rule.scheduled_time||"未指定時間"}{item.rule.end_time?` – ${item.rule.details.end_next_day==="true"?"隔天 ":""}${item.rule.end_time}`:""} · 台灣時間</p>}{item.rule.description&&<p className="care-note-text">{item.rule.description}</p>}{Object.entries(item.rule.details).filter(([k,v])=>v&&k!=="end_next_day").map(([k,v])=><p className="care-note-text anx-schedule-detail" key={k}>{detailFields[item.rule.schedule_type].find(field=>field.key===k)?.label||"資訊"}：{v}</p>)}<p className="anx-form-help">{item.rule.assigned_members.length?`負責人：${item.rule.assigned_members.map(id=>id===context?.user_id?"我":memberNames[id]||"已授權成員").join("、")}`:"未指定負責人"}</p>{reminderDue(item,now)&&<p className="care-notice" role="status">App 內提醒：安排時間即將到或已到。</p>}<p className="anx-schedule-state" data-status={item.rule.requires_confirmation?prior?.status||"awaiting":"info"}>{arrangementStatus({...source,...item.rule},prior)}</p>{prior&&<ScheduleReportTimes report={prior} reporter={prior.reported_by===context?.user_id?"我":memberNames[prior.reported_by]} />}<div className="anx-record-actions">{canReport(item)&&<button type="button" className="care-text-button anx-report-action" onClick={()=>openReport(item)}>{prior?"更正回報":"回報執行情況"}</button>}{canEdit(source)&&<button type="button" className="care-text-button" onClick={()=>{setFormError("");setEditor(source);}}>編輯明日起的規則</button>}</div></div></li>;
 }

 const prior=report?previousReport(report):undefined;
 const reportDialog=report&&report.day===day&&<CareDialog title="回報實際執行情況" closeLabel="關閉回報" busy={saving} onClose={()=>{if(reportDirty.current&&!window.confirm("放棄尚未儲存的回報嗎？"))return;setReport(null);onDismiss?.();}}>
  <form className="care-profile-form" onChange={()=>{reportDirty.current=true;}} onSubmit={event=>{
   event.preventDefault();
   const fields=new FormData(event.currentTarget);
   const status=fields.get("status");
   if(status!=="completed"&&status!=="not_done"&&status!=="pending_later")return;
   const actualTime=service.mode==="demo"?(status==="completed"?String(fields.get("actual_time")||"")||null:null):undefined;
   if(actualTime&&!isValidActualTime(actualTime,report.day)){
    setFormError("請填寫排定當天、已經發生的執行時間。若不確定，可以留空。");
    return;
   }
   void saveReport(status,String(fields.get("notes")||""),actualTime);
  }}>
   <p><strong>{report.rule.title}</strong></p>
   {report.rule.schedule_type==="medication"&&report.rule.details.dosage&&<p className="anx-form-help">排定劑量：{report.rule.details.dosage}</p>}
   <p className="anx-form-help">排定時間：{displayDay(report.day)} {report.rule.scheduled_time||"未指定時刻"}。回報時間由系統記錄。</p>
   {prior&&<ScheduleReportTimes report={prior}/>}
   <fieldset disabled={saving}>
    <label className="care-field"><span>執行情況</span>
     <select name="status" required value={reportStatus} onChange={event=>setReportStatus(event.target.value as ReportStatus|"")}>
      <option value="" disabled>請選擇執行情況</option>
      <option value="completed">{report.rule.schedule_type==="medication"?"已服用":"已完成"}</option>
      <option value="not_done">{report.rule.schedule_type==="medication"?"今天未服用":"今天未執行"}</option>
      <option value="pending_later">稍後回報</option>
     </select>
    </label>
    {reportStatus==="pending_later"&&<p className="anx-form-help">這筆仍會列為待回報，不會發送新的提醒。</p>}
    {service.mode==="demo"&&reportStatus==="completed"&&<label className="care-field">
     <span>實際執行時間（選填，台灣時間）</span><input name="actual_time" type="time" defaultValue={prior?.actual_time?.slice(0,5)||""}/>
     <small>僅填排定當天的時間。不確定就留空，會顯示「未記錄」。</small>
    </label>}
    <label className="care-field"><span>補充說明（選填）</span><textarea name="notes" rows={3} maxLength={2000} defaultValue={prior?.notes||""}/></label>
   </fieldset>
   {formError&&<p role="alert">{formError}</p>}
   <button type="submit" className="care-button" disabled={saving}>{saving?"儲存中…":"儲存回報"}</button>
  </form>
 </CareDialog>;
 const cancelSchedule=()=>{if(!scheduleDirty.current||window.confirm("放棄尚未儲存的安排嗎？")){scheduleDirty.current=false;setEditor(null);}};
 if(quickReport){
   if(state==="loading")return <p role="status">正在讀取安排…</p>;
   if(state==="error")return <div role="alert">{error}<button type="button" className="care-text-button" onClick={retryRead}>重新讀取</button></div>;
   if(home)return reportDialog||<p role="status">此安排目前無法回報。<button type="button" onClick={onDismiss}>返回</button></p>;
   const doses=allowed.filter(item=>item.rule.requires_confirmation);
   return <div className="family-list">{!doses.length?<p>今天沒有需要回報的用藥安排。要設定用藥時間，請到「安排」點「新增安排」，再選「用藥安排」。</p>:doses.map(item=>{
     const prior=previousReport(item);
     return <button type="button" key={item.key} disabled={!canReport(item)} onClick={()=>openReport(item)}>
       <AppIcon name="pill"/><span>{item.rule.scheduled_time?.slice(0,5)} {item.rule.title}<small>{arrangementStatus(item.rule,prior)}</small></span>
       <AppIcon name="arrow"/>
     </button>;
   })}{reportDialog}</div>;
 }
 if(home){
  const ready=state==="ready"&&day===today;
  const medication=occurrences.filter(item=>item.rule.schedule_type==="medication");
  const planned=medication.filter(item=>item.rule.requires_confirmation);
  const taken=planned.filter(item=>previousReport(item)?.status==="completed").length;
  const next=ready?pending[0]:undefined;
  return <>
   <div className="anx-dashboard-stats">
    <DashboardPriority readable={ready} loading={state==="loading"||day!==today} pending={pending.length} completed={completed} notDone={notDone} nowTime={taipeiTime}
      next={next} nextHref={next?careHref({view:scheduleOwner(next.rule.schedule_type),space:profile,date:next.day,item:next.schedule_id}):undefined}
      pendingHref={ready?careHref({view:"reminders",space:profile,date:day,filter:"pending"}):undefined}/>
    <DashboardStat tone="violet" label="今日用藥" value={!ready?"—":planned.length?`${taken} / ${planned.length}`:"—"} suffix={ready&&planned.length?"次":undefined}
      progress={ready?{value:taken,total:planned.length}:undefined}
      note={ready?(planned.length?"已回報服用":medication.length?"今日用藥僅需提醒":"今日沒有排定用藥"):"尚無可顯示資料"} href={ready&&medication.length?careHref({view:"medication",space:profile,date:day}):undefined}/>
    <DashboardAppointment appointment={appointment} readable={ready} href={appointment?careHref({view:"calendar",space:profile,date:appointment.day,item:appointment.schedule_id}):undefined}/>
    {homePanels?.healthStat}
   </div>
   <div className="anx-dashboard-grid">
    <section className="anx-panel anx-home-schedule" aria-labelledby="anx-home-schedule-title">
     <div className="anx-panel-heading"><h2 id="anx-home-schedule-title" ref={heading} tabIndex={-1}>今日照護時間軸</h2><a className="care-text-button" href={careHref({view:"reminders",space:profile,date:day})}>查看完整計畫</a></div>
     {notice&&<p className="care-notice" role="status" ref={feedback} tabIndex={-1}>{notice}</p>}
     {state==="loading"||day!==today?<p role="status">讀取今日待辦中…</p>:state==="error"?<div role="alert"><p>{error}</p><button type="button" className="care-text-button" onClick={retryRead}>重新讀取</button></div>:<>
      {occurrences.length?<ol className="anx-dashboard-timeline" aria-label="今日照護事項">{occurrences.map(item=>{
       const result=previousReport(item);
       const clock=item.rule.scheduled_time?.slice(0,5);
       const status=!item.rule.requires_confirmation?"info":result?.status??(clock&&clock>taipeiTime?"future":"awaiting");
       const labels={info:"僅提醒",completed:"已完成",not_done:"未執行",pending_later:"稍後回報",future:"待執行",awaiting:"待確認"};
       return <li key={item.key} className="anx-dash-event" data-status={status}>
        <span className="anx-event-dot" aria-hidden="true">{status==="completed"&&<AppIcon name="check"/>}</span><span className="anx-event-time">{clock||"未指定"}</span>
        <a className="anx-event-body" href={careHref({view:scheduleOwner(item.rule.schedule_type),space:profile,date:item.day,item:item.schedule_id})}><span className="anx-event-title">{item.rule.schedule_type==="medication"?item.rule.details.medication_name||item.rule.title:item.rule.title}{item.rule.schedule_type==="medication"&&item.rule.details.dosage&&<small>{item.rule.details.dosage}</small>}</span><span className="anx-event-status">{labels[status]}</span></a>
       </li>;
      })}</ol>:<p className="anx-empty-copy">今天沒有排定的照護事項。</p>}
      {latest&&<details className="anx-timeline-handover"><summary>最近一筆回報</summary><p>{latest.arrangement_snapshot.title} · {arrangementStatus(latest.arrangement_snapshot,latest)}</p><ScheduleReportTimes report={latest} reporter={latest.reported_by===context?.user_id?"我":memberNames[latest.reported_by]}/></details>}
     </>}
    </section>
    {homePanels?.health}{homePanels?.trend}
   </div>
  </>;
 }
 const period=(item:ScheduleOccurrence)=>!item.rule.scheduled_time?"未指定時間":item.rule.scheduled_time<"12:00"?"上午":item.rule.scheduled_time<"18:00"?"下午":"晚上";
 const createLabel=unified?"新增安排":newScheduleLabels[mode];
 return <section className="anx-care-schedule" data-owner={mode} aria-label="照護安排內容">
 {service.mode==="demo"&&<DemoLabel/>}
 <div className="anx-schedule-tools"><div className="care-arrangements-toolbar family-agenda-tools">
 {unified&&<a className="care-text-button" href={careHref({view:mode==="calendar"?"reminders":"calendar",space:profile,date:day,filter})}><AppIcon name={mode==="calendar"?"records":"calendar"}/>{mode==="calendar"?"清單":"月曆"}</a>}<label className="care-field"><span>查看日期</span><input type="date" value={day} min="1800-02-01" max="9998-11-30" onChange={event=>{if(event.target.value&&event.target.validity.valid)changeDay(event.target.value);}}/></label><button type="button" className="care-button" disabled={!canWrite||state!=="ready"} onClick={()=>{setFormError("");setEditor("new");}}><AppIcon name="plus"/>{createLabel}</button></div></div>

 <div className={mode==="calendar"&&rulesLoaded?"anx-calendar-split":undefined}>
 {mode==="calendar"&&rulesLoaded&&<CalendarPage day={day} rows={rows} onDay={changeDay} view={range} onRange={changeRange}/>}
 <div className="anx-agenda">
 <div className="anx-schedule-results-heading"><div className="guide-heading"><h2 ref={heading} tabIndex={-1}>{displayDay(day)}的安排</h2><HelpHint topic="time"/></div>
  <label className="care-field"><span>篩選安排</span><select value={filter} onChange={event=>{const next=event.target.value as ScheduleFilter;setFilter(next);setTarget(undefined);writeCareRoute({view:mode,space:profile,date:day,filter:next,range},true);}}>
   {(Object.keys(scheduleFilters) as ScheduleFilter[]).filter(key=>key!=="medication"||unified).map(key=><option key={key} value={key} disabled={key==="mine"&&!context?.user_id}>{scheduleFilters[key]}</option>)}
  </select></label>
 </div>
 {notice&&<p className="care-notice" role="status" ref={feedback} tabIndex={-1}>{notice}</p>}
 {state==="loading"?<p role="status">讀取照護安排中…</p>:state==="error"?<div role="alert" className="care-notice care-notice-error"><p>{error}</p><button type="button" className="care-text-button" onClick={retryRead}>重新讀取</button></div>:<>
 {target&&!matching.some(item=>item.key===target)&&<p className="care-notice care-notice-error" role="alert">找不到這筆項目，可能已移除、日期不符或沒有存取權限。</p>}
 {!allowed.length?<p className="anx-empty-copy">這一天沒有排定的{unified?"照護安排":"用藥"}。
  {day<today?<button type="button" className="care-text-button" onClick={()=>changeDay(today)}>回到今天</button>:
    canWrite?unified?"點「新增安排」，就能排入回診、用藥或日常照護。":"點「新增用藥」，設定服藥時間和重複週期。":"可切換日期查看其他安排。"}</p>:<>
  {filter!=="all"&&<p role="status" className="anx-filter-count">{scheduleFilters[filter]}：{matching.length} 項</p>}
  {!matching.length&&<p className="anx-empty-copy">這一天沒有符合篩選的安排。{filter!=="all"&&<button type="button" className="care-text-button" onClick={()=>{setFilter("all");writeCareRoute({view:mode,space:profile,date:day,range},true);}}>顯示全部安排</button>}</p>}
  {["上午","下午","晚上","未指定時間"].map(label=>{
    const items=matching.filter(item=>period(item)===label);
    return items.length?<section className="family-period" key={label}><h3>{label}</h3><ul className="anx-record-list">{items.map(occurrenceCard)}</ul></section>:null;
  })}
 </>}
 {<details className="anx-all-schedule-rules"><summary>管理{unified?"安排":"用藥"}規則</summary><ul className="anx-record-list">{rows.filter(row=>handles(normalizeSchedule(row).schedule_type)).map(row=><li className="anx-panel" key={row.id}><h3>{row.title}</h3><p>{row.recurrence_type==="daily"?"每天":row.recurrence_type==="weekly"?"每週指定日":"單次"} · {row.effective_from}起 · 最新規則{row.is_active?"啟用":"暫停"}</p><p className="anx-form-help">規則版本{row.version||1}；修改及暫停只影響明日起。過去日期依當時規則呈現。</p>{canEdit(row)&&<button type="button" className="care-text-button" onClick={()=>{setFormError("");setEditor(row);}}>編輯／暫停安排</button>}</li>)}</ul></details>}
 </>}
 </div></div>
 {editor&&<CareDialog title={editor==="new"?createLabel:"編輯安排"} closeLabel="關閉照護安排表單" busy={saving} onClose={cancelSchedule}><div onChangeCapture={()=>{scheduleDirty.current=true;}}><ScheduleForm key={editor==="new"?"new":editor.id} service={service} owner={editor==="new"?mode:scheduleOwner(normalizeSchedule(editor).schedule_type)} unified={unified} profile={profile} day={day} existing={editor==="new"?null:editor} saving={saving} error={formError} onSave={save} onClose={cancelSchedule}/></div></CareDialog>}
 {reportDialog}
 </section>;
}
