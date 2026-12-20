"use client";
import {useEffect,useState} from "react";
import type {CareAppService} from "./part2Service";
import type {AuthorizedReminder} from "./part2Model";
import {DemoLabel} from "./AppDesign";
export function AuthorizedReminders({service,profile}:{service:CareAppService;profile:string}){
 const [rows,setRows]=useState<AuthorizedReminder[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(true),[reload,setReload]=useState(0),[more,setMore]=useState(false),[paging,setPaging]=useState(false);
 useEffect(()=>{let cancelled=false;setLoading(true);setError("");setRows([]);void service.reminders(profile).then(data=>{if(!cancelled){setRows(data);setMore(data.length===20);}}).catch(err=>{if(!cancelled)setError(err instanceof Error?err.message:"讀取失敗。");}).finally(()=>{if(!cancelled)setLoading(false);});return()=>{cancelled=true;};},[service,profile,reload]);
 return <section>{service.mode==="demo"&&<DemoLabel/>}<p className="anx-form-help">僅顯示已授權照護對象的今日提醒。不代表已執行或服藥；此唯讀入口不提供假回報或更改安排。</p>{loading&&<p role="status">讀取提醒中…</p>}{error&&<div role="alert"><p>{error}</p><button type="button" className="care-text-button" onClick={()=>setReload(x=>x+1)}>重新讀取</button></div>}{!loading&&!error&&!rows.length&&<p>今天沒有已排定的提醒。</p>}<ul className="anx-record-list">{rows.map(row=><li key={row.id} className="anx-panel"><h3>{row.title}</h3><p>{row.scheduled_time?.slice(0,5)||"未指定時間"}</p><p className="care-note-text">{row.description}</p></li>)}</ul>{more&&<button type="button" className="care-text-button" disabled={paging} onClick={async()=>{setPaging(true);try{const data=await service.reminders(profile,rows.length);setRows(old=>[...old,...data]);setMore(data.length===20);}catch(err){setError(err instanceof Error?err.message:"讀取失敗。");}finally{setPaging(false);}}}>載入更多提醒</button>}</section>;
}
