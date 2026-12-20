"use client";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { CareDialog } from "./components";
import { displayDay, recordGroups, taipeiDay, type RecordGroup } from "./part2Model";
import { scheduleOccurrences, scheduleTypes, type ScheduleOccurrence } from "./scheduleModel";
import type { CareAppService } from "./part2Service";

type Result={key:string;label:string;detail:string;open:()=>void};
export function WorkspaceSearch({service,profile,name,onClose,onSchedule,onRecords}:{service:CareAppService;profile:string;name:string;onClose:()=>void;onSchedule:(item:ScheduleOccurrence)=>void;onRecords:(group:RecordGroup,id:string,day:string)=>void}){
  const [query,setQuery]=useState(""),[result,setResult]=useState<Result[]>([]),[state,setState]=useState<"idle"|"loading"|"ready"|"error">("idle");
  const version=useRef(0);
  useEffect(()=>()=>{version.current++;},[]);
  async function search(){
    const term=query.trim().toLocaleLowerCase("zh-TW");
    if(!term)return;
    const ticket=++version.current,day=taipeiDay(),groups=Object.keys(recordGroups) as RecordGroup[];
    const match=(value:string)=>value.toLocaleLowerCase("zh-TW").includes(term);
    setState("loading");setResult([]);
    try {
      const [rules,lists]=await Promise.all([service.schedules(profile),Promise.all(groups.map(group=>service.records(profile,day,group)))]);
      if(ticket!==version.current)return;
      const schedules=scheduleOccurrences(rules.filter(row=>row.elderly_profile_id===profile),day).filter(item=>match([item.rule.title,item.rule.description,scheduleTypes[item.rule.schedule_type],...Object.values(item.rule.details)].join(" "))).map(item=>({key:item.key,label:item.rule.title,detail:`${scheduleTypes[item.rule.schedule_type]} · ${item.rule.scheduled_time?.slice(0,5)||"未指定時間"}`,open:()=>onSchedule(item)}));
      const records=lists.flatMap((items,index)=>items.filter(row=>row.elderly_profile_id===profile&&row.record_date===day&&match(row.notes)).map(row=>({key:row.id,label:row.notes.trim().slice(0,100),detail:`照護紀錄 · ${recordGroups[groups[index]].label}`,open:()=>onRecords(groups[index],row.id,day)})));
      setResult([...schedules,...records]);setState("ready");
    }catch{if(ticket===version.current)setState("error");}
  }
  return <CareDialog title="搜尋照護空間" closeLabel="關閉搜尋" onClose={onClose}>
    <p className="anx-form-help">搜尋「{name}」今天的排程及照護紀錄（每個分類近期 20 筆）。</p>
    <form className="anx-search-form" onSubmit={event=>{event.preventDefault();void search();}}>
      <label className="care-field"><span>關鍵字</span><input type="search" value={query} maxLength={80} onChange={event=>{version.current++;setQuery(event.target.value);setResult([]);setState("idle");}} placeholder="搜尋紀錄、用藥或行程" required/></label>
      <button className="care-button" type="submit" disabled={!query.trim()||state==="loading"}><Search size={18} aria-hidden="true"/>搜尋</button>
    </form>
    {state==="loading"&&<p role="status">搜尋中…</p>}
    {state==="error"&&<p role="alert">無法讀取今天的照護資料，請再試一次。</p>}
    {state==="ready"&&<p role="status">{result.length?displayDay(taipeiDay())+` · ${result.length} 筆符合`:"今天沒有符合的紀錄或安排。"}</p>}
    {result.length>0&&<ul className="anx-search-results">{result.map(item=><li key={item.key}><button type="button" onClick={()=>{onClose();item.open();}}><strong>{item.label}</strong><small>{item.detail}</small></button></li>)}</ul>}
  </CareDialog>;
}
