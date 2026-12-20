import type { ReactNode } from "react";
import { Activity, CalendarCheck, CalendarDays, ChevronRight, HeartPulse, Pill } from "lucide-react";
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
export function DashboardPanelTitle({kind,children}:{kind:"activity"|"chart";children:ReactNode}){
  const Icon=kind==="chart"?Activity:HeartPulse;
  return <><Icon size={23} strokeWidth={1.8} aria-hidden="true"/>{children}</>;
}
