"use client";
import {useEffect,useState} from "react";
import {HelpHint} from "./CareGuide";
import {AppIcon} from "./AppDesign";
import {RecordDatePicker} from "./CareRecordsPage";
import {CareSchedulePage} from "./CareSchedulePage";
import {healthMetrics} from "./HealthDataPage";
import {MeasurementSummary} from "./MeasurementSummary";
import {careHref,writeCareRoute} from "./careRoute";
import {buildFeed,filters,readNotes,type Filter} from "./familyFeed";
import {displayDay,localTimestamp,metrics,shiftDay,taipeiDay,type SpaceContext} from "./part2Model";
import {nextAppointment,scheduleOccurrences,summarizeCareDay} from "./scheduleModel";
import type {CareAppService} from "./part2Service";

const icons={food:"utensils",medication:"pill",sleep:"sleep",activity:"walk",health:"vitals",other:"notebook"} as const;
async function loadDay(service:CareAppService,profile:string,day:string,context:SpaceContext,today:boolean){
  const historical=service.mode==="live"&&day<shiftDay(taipeiDay(),-6);
  const [notes,reports,measurements,rules,members]=await Promise.all([
    readNotes(service,profile,day),service.scheduleReports(profile,day,day),
    historical?[]:Promise.all(healthMetrics.map(metric=>service.measurements(profile,metric))),
    today?service.schedules(profile):[],context.can_contribute?service.scheduleAssignees(profile).catch(()=>[]):[]
  ]);
  const scoped=reports.filter(row=>row.elderly_profile_id===profile&&row.scheduled_date===day);
  const schedules=rules.filter(row=>row.elderly_profile_id===profile);
  const occurrences=scheduleOccurrences(schedules,day);
  return {day,historical,entries:buildFeed(profile,day,notes,scoped,measurements.flat()),
    names:new Map(members.map(row=>[row.user_id,row.name])),
    pending:summarizeCareDay(occurrences,scoped,day).pending,
    meds:occurrences.filter(item=>item.rule.schedule_type==="medication"&&item.rule.requires_confirmation),
    reports:scoped,appointment:today?nextAppointment(schedules,scoped,new Date()):undefined};
}
type DayData=Awaited<ReturnType<typeof loadDay>>;
export function FamilyDay({service,profile,context,today=false,day:initial,revision,onAdd,instructions}:{
  service:CareAppService;profile:string;context:SpaceContext;today?:boolean;day?:string;revision:number;onAdd:()=>void;instructions?:string|null
}){
  const [day,setDay]=useState(()=>initial&&initial<taipeiDay()?initial:taipeiDay());
  const [filter,setFilter]=useState<Filter>("all");
  const [reload,retry]=useState(0);
  const [data,setData]=useState<DayData|null>(null);
  const [error,setError]=useState("");
  const [target,setTarget]=useState("");
  const [notice,setNotice]=useState("");
  useEffect(()=>{
    if(!today)return;
    const tick=()=>setDay(taipeiDay());
    const id=setInterval(tick,30000);
    window.addEventListener("focus",tick);
    return ()=>{clearInterval(id);window.removeEventListener("focus",tick);};
  },[today]);
  useEffect(()=>{
    let active=true;
    loadDay(service,profile,day,context,today).then(result=>{if(active){setData(result);setError("");}}).catch(err=>{
      if(active)setError(err?.status===403?"目前沒有查看權限。":err?.status===503?"照護服務暫時無法使用。":"無法讀取完整紀錄，請確認連線後再試。");
    });
    return ()=>{active=false;};
  },[service,profile,day,context,today,revision,reload]);
  function change(value:string){
    setDay(value);setError("");setNotice("");setData(null);
    writeCareRoute({view:"records",space:profile,date:value},true);
  }
  const list=data?.entries||[],latest=list.find(item=>item.note);
  const updated=list.map(item=>item.updated).filter(Boolean).sort().at(-1);
  const visible=list.filter(item=>filter==="all"||item.category===filter);
  const pending=data?.pending||[],visit=data?.appointment;
  const mayReport=(item:typeof pending[number])=>{
    const prior=data?.reports.find(row=>row.arrangement_id===item.schedule_id);
    return context.can_contribute&&(!prior||context.can_manage||prior.reported_by===context.user_id);
  };
  const next=pending.find(mayReport)||pending[0];
  const meds=data?.meds||[];
  const reported=meds.filter(item=>data?.reports.some(r=>r.arrangement_id===item.schedule_id&&r.status!=="pending_later"));
  const count=(category:Filter)=>list.filter(e=>e.category===category&&(!e.report||e.report.status==="completed")).length;
  return <section className="family-day" aria-label={today?"今日照護":"照護紀錄"}>
    {!today&&<>
      <div className="family-date"><RecordDatePicker day={day} onChange={change}/><button type="button" onClick={()=>change(taipeiDay())}>今天</button></div>
      <div className="family-filters" role="group" aria-label="篩選紀錄">{(Object.keys(filters) as Filter[]).map(key=>
        <button type="button" key={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{filters[key]}</button>)}</div>
    </>}
    {notice&&<p role="status" className="care-notice">{notice}</p>}
    {error?<div className="care-notice" role="alert">{error} <button type="button" className="care-text-button" onClick={()=>{setError("");setData(null);retry(n=>n+1);}}>重新讀取</button></div>:!data||data.day!==day?<p role="status">正在整理照護紀錄…</p>:<>
    {today&&<div className="family-brief">
      <div className="family-lead">
        <div><span><AppIcon name="heart"/>今日生活</span>{updated&&<small>最近更新 {localTimestamp(new Date(updated)).slice(11)}</small>}</div>
        <h2 tabIndex={-1}>{latest?.text||(list.length?"今天還沒有生活筆記":"今天還沒有新的紀錄")}</h2>
        <div className="family-stats">
          <div><span><AppIcon name="utensils"/>飲食</span><strong>{count("food")?count("food")+" 筆":"尚未記錄"}</strong></div>
          <div><span><AppIcon name="pill"/>用藥回報</span><strong>{meds.length?reported.length+" / "+meds.length:"無需回報"}</strong></div>
          <div><span><AppIcon name="sleep"/>睡眠</span><strong>{count("sleep")?count("sleep")+" 筆":"尚未記錄"}</strong></div>
        </div>
      </div>
      <div className="family-attention">
        <div className="family-row"><div className="guide-heading"><h2>待回報{pending.length?" · "+pending.length:""}</h2><HelpHint topic="pending"/></div><a href={careHref({view:"reminders",space:profile,date:day})}>查看安排<AppIcon name="arrow"/></a></div>
        {next?<div className="family-row"><div><small>{next.rule.scheduled_time?.slice(0,5)||"時間未定"} · {data.reports.some(r=>r.arrangement_id===next.schedule_id)?"稍後回報":"尚未回報"}</small><strong>{next.rule.title}</strong></div>
          {mayReport(next)&&<button type="button" className="care-button" onClick={()=>setTarget(next.key)}>回報</button>}</div>:<p>目前沒有待回報的安排</p>}
        {visit&&<a className="family-visit" href={careHref({view:"calendar",space:profile,date:visit.day,item:visit.schedule_id})}><AppIcon name="calendar"/>下次回診 · {displayDay(visit.day)} {visit.rule.scheduled_time} · {visit.rule.title}</a>}
        {instructions&&<details><summary>照護注意事項</summary><p className="care-note-text">{instructions}</p></details>}
      </div>
    </div>}
    <div className="family-log">
      <div className="family-row"><div className="guide-heading"><h2>{today?"今日動態":`${filters[filter]}紀錄 · ${visible.length} 筆`}</h2>{visible.some(entry=>entry.report)&&<HelpHint topic="time"/>}</div>{today&&<a href={careHref({view:"records",space:profile})}>全部紀錄<AppIcon name="arrow"/></a>}</div>
      {data.historical&&<p>健康量測僅提供最近七天資料。</p>}
      {!visible.length?<div className="family-empty"><p>{filter==="all"?"這一天還沒有照護紀錄":"這一天還沒有這類紀錄"}</p>
        {filter!=="all"?<button type="button" className="care-text-button" onClick={()=>setFilter("all")}>查看全部分類</button>:
          day!==taipeiDay()?<button type="button" className="care-text-button" onClick={()=>change(taipeiDay())}>回到今天</button>:
          context.can_contribute?<><p>剛吃完早餐或喝了水？從「飲食」開始記一筆。</p>
            <button type="button" onClick={onAdd} className="care-text-button">新增紀錄</button></>:
            <p>你目前只能查看紀錄。家人新增後，就能在這裡看到。</p>}</div>:
      <ol>{visible.slice(0,today?5:undefined).map(item=>{
        const reading=item.measurement,report=item.report;
        const name=item.author===context.user_id?"我":data.names.get(item.author);
        return <li key={item.key}><a href={item.href}>
          <span className="family-clock">{item.time}{report&&<small>{report.actual_time?"執行":"回報"}</small>}</span>
          <span className="family-symbol" data-tone={item.category}><AppIcon name={icons[item.category]}/></span>
          <div><strong>{reading?metrics[reading.measurement_type].label:item.text}</strong>
            {reading&&<MeasurementSummary row={reading} unit={reading.unit} compact/>}
            <small>{item.label}{name?" · "+name:""}</small>
            {report&&<small>排定 {report.arrangement_snapshot.scheduled_time?.slice(0,5)||"未指定"} · 執行 {report.actual_time?.slice(0,5)||"未記錄"} · 回報 {localTimestamp(new Date(report.reported_at)).slice(11)}</small>}
          </div><AppIcon name="arrow"/>
        </a></li>;
      })}</ol>}
    </div>
    {target&&<CareSchedulePage key={target} mode="home" profile={profile} context={context} service={service} initialTarget={target} onDismiss={()=>setTarget("")} quickReport={()=>{setTarget("");setNotice("已儲存回報。");retry(n=>n+1);}}/>}
    </>}
  </section>;
}
