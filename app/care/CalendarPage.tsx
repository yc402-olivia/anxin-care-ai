import { AppIcon } from "./AppDesign";
import { calendarRanges, type CalendarRange } from "./careRoute";
import { monthDays, moveMonth, scheduleOccurrences, type CareSchedule } from "./scheduleModel";
import { displayDay, shiftDay, taipeiDay } from "./part2Model";
import { weekdays } from "./arrangements";
/** Pure date projection over the same schedule rules, never a second event store. */
export function CalendarPage({day,onDay,rows,view,onRange}:{day:string;onDay:(day:string)=>void;rows:CareSchedule[];view:CalendarRange;onRange:(range:CalendarRange)=>void}) {
 const month=day.slice(0,7),today=taipeiDay(), offset=new Date(`${day}T00:00:00Z`).getUTCDay();
 const days=view==="month"?monthDays(month):Array.from({length:7},(_,i)=>shiftDay(day,i-offset));
 const first="1800-02-01",last="9998-11-30";
 const rangeLabel=view==="month"?`${month.replace("-"," 年 ")} 月`:view==="week"?`${days[0]} – ${days[6]}`:displayDay(day);
 const step=(direction:number)=>view==="month"?`${moveMonth(month,direction)}-01`:shiftDay(day,direction*(view==="week"?7:1));
 const unit=view==="month"?"一個月":view==="week"?"一週":"一天";
 return <section className="anx-schedule-calendar anx-panel" aria-label="照護行事曆">
  <div className="anx-calendar-view" role="group" aria-label="行事曆範圍">{calendarRanges.map((option,i)=><button key={option} type="button" className="care-text-button" aria-pressed={view===option} onClick={()=>onRange(option)}>{["日","週","月"][i]}</button>)}</div>
  <div className="anx-calendar-toolbar"><button type="button" className="anx-icon-button" aria-label={`上${unit}`} disabled={step(-1)<first} onClick={()=>onDay(step(-1))}><AppIcon name="back"/></button><h2>{rangeLabel}</h2><button type="button" className="anx-icon-button" aria-label={`下${unit}`} disabled={step(1)>last} onClick={()=>onDay(step(1))}><AppIcon name="arrow"/></button><button type="button" className="care-text-button" onClick={()=>onDay(today)}>今天</button></div>
  {view!=="day"&&<><div className="anx-calendar-week" aria-hidden="true">{weekdays.map(name=><span key={name}>{name}</span>)}</div><div className="anx-calendar-days">{days.map(date=>{const count=scheduleOccurrences(rows,date).length;return <button type="button" key={date} aria-label={`${date}，${count} 項安排`} disabled={date<first||date>last} aria-pressed={day===date} aria-current={date===today?"date":undefined} className={date.slice(0,7)!==month?"is-other-month":""} onClick={()=>onDay(date)}><strong>{Number(date.slice(8))}</strong><small>{count?`${count} 項`:"　"}</small></button>;})}</div></>}
 </section>;
}
