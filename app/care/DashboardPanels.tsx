import type { ReactNode } from "react";
import { Activity, CalendarCheck, CalendarDays, ChevronRight, CircleCheck, Clock3, HeartPulse, Pill } from "lucide-react";
import type { ScheduleOccurrence } from "./scheduleModel";

export function DashboardStat({tone,label,value,suffix,note,progress,href}:{tone:"blue"|"violet"|"mint"|"peach";label:string;value:ReactNode;suffix?:string;note?:ReactNode;progress?:{value:number;total:number};href?:string}){
  const Icon={blue:HeartPulse,violet:Pill,mint:CalendarCheck,peach:CalendarDays}[tone];
  const body=<><div className="anx-stat-top"><span className="anx-stat-icon"><Icon size={26} strokeWidth={1.8} aria-hidden="true"/></span><div><span className="anx-stat-label">{label}</span><strong className="anx-stat-value">{value}{suffix&&<small>{suffix}</small>}</strong></div></div>
    {progress&&progress.total>0&&<progress aria-label={label} value={progress.value} max={progress.total}/>}
    {note&&<span className="anx-stat-note">{note}{href&&<ChevronRight size={17} aria-hidden="true"/>}</span>}</>;
  return href?<a className={`anx-stat tone-${tone}`} href={href}>{body}</a>:<article className={`anx-stat tone-${tone}`}>{body}</article>;
}
export function DashboardAppointment({appointment,readable,href}:{appointment?:ScheduleOccurrence;readable:boolean;href?:string}){
  const date=appointment?new Date(`${appointment.day}T12:00:00+08:00`):null;
  const label=date?new Intl.DateTimeFormat("zh-TW",{month:"numeric",day:"numeric",timeZone:"Asia/Taipei"}).format(date):"—";
  return <DashboardStat tone="peach" label="近期回診" value={label}
    suffix={date?new Intl.DateTimeFormat("zh-TW",{weekday:"short",timeZone:"Asia/Taipei"}).format(date):undefined}
    note={appointment?`${appointment.rule.scheduled_time?.slice(0,5)||"時間未指定"} · ${appointment.rule.details.department||appointment.rule.title}`:readable?"沒有已排定的回診":"尚無可顯示資料"}
    href={href}/>;
}

/** The primary dashboard entry displays actual schedule/report state, never a health score. */
export function DashboardPriority({readable,loading,next,nextHref,pendingHref,pending,completed,notDone,nowTime}:{
  readable:boolean;loading:boolean;next?:ScheduleOccurrence;nextHref?:string;pendingHref?:string;
  pending:number;completed:number;notDone:number;nowTime:string;
}){
  const total=pending+completed+notDone;
  const fraction=readable&&total>0?completed/total:0;
  const clock=next?.rule.scheduled_time?.slice(0,5);
  const nextLabel=clock&&clock<=nowTime?"尚待回報":"下一項照護任務";
  return <section className="anx-priority-card" aria-labelledby="anx-priority-title">
    <div className="anx-priority-head">
      <span className="anx-priority-icon"><CalendarCheck size={22} strokeWidth={1.8} aria-hidden="true"/></span>
      <div><h2 id="anx-priority-title">今日照護任務</h2><p>台灣時間 · 需回報</p></div>
      {readable&&pendingHref&&<a className="anx-priority-list" href={pendingHref}>待回報列表 <ChevronRight size={16} aria-hidden="true"/></a>}
    </div>
    <div className="anx-priority-main">
      <div className="anx-priority-copy">
        <span className="anx-priority-count">{readable?pending:"—"} <small>項待回報</small></span>
        {readable?<p>已完成 {completed} · 未執行 {notDone}</p>:<p>{loading?"正在讀取照護安排…":"目前無法顯示照護安排"}</p>}
      </div>
      {readable&&total>0&&<div className="anx-care-ring" aria-label={`照護任務完成 ${completed} 件，共 ${total} 件需回報`}>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle className="anx-ring-track" cx="60" cy="60" r="51"/>
          {fraction>0&&<circle className="anx-ring-value" cx="60" cy="60" r="51" pathLength="100" strokeDasharray={`${fraction*100} 100`}/>}
        </svg><span><strong>{completed}<small>/{total}</small></strong><small>已完成</small></span>
      </div>}
    </div>
    {readable&&next&&nextHref?<a className="anx-priority-next" href={nextHref}>
      <Clock3 size={20} aria-hidden="true"/><span><small>{nextLabel} · {clock||"時間未指定"}</small><strong>{next.rule.title}</strong></span><span className="anx-priority-arrow"><ChevronRight size={22} aria-hidden="true"/></span>
    </a>:readable?<div className="anx-priority-empty"><CircleCheck size={20} aria-hidden="true"/><span>{total?"今天已沒有待回報的照護任務":"今天沒有排定需回報的照護任務"}</span></div>:null}
  </section>;
}
export function DashboardPanelTitle({kind,children}:{kind:"activity"|"chart";children:ReactNode}){
  const Icon=kind==="chart"?Activity:HeartPulse;
  return <><Icon size={23} strokeWidth={1.8} aria-hidden="true"/>{children}</>;
}
