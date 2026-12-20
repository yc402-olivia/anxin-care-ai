"use client";
import { useEffect, useState } from "react";
import type { CareAppService } from "./part2Service";
import type { ScheduleReport } from "./scheduleModel";
import { ScheduleReportTimes } from "./ScheduleReportTimes";
import { reportOwner, ownerLabels } from "./careOwnership";
import { careHref } from "./careRoute";
export function ScheduleReportRecords({service,profile,day,medicationOnly=false}:{service:CareAppService;profile:string;day:string;medicationOnly?:boolean}){
 const [rows,setRows]=useState<ScheduleReport[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(true),[reload,setReload]=useState(0);
 useEffect(()=>{let active=true;setLoading(true);setError("");void service.scheduleReports(profile,day,day).then(data=>{if(active)setRows(data);}).catch(()=>{if(active)setError("無法讀取照護安排回報。");}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[service,profile,day,reload]);
 const visible=rows.filter(row=>!medicationOnly||reportOwner(row.arrangement_snapshot)==="medication");
 return <details className="anx-schedule-records"><summary>{medicationOnly?"用藥回報歷史":"照護安排回報紀錄"}</summary>{loading?<p role="status">讀取回報中…</p>:error?<p role="alert">{error}<button type="button" className="care-text-button" onClick={()=>setReload(x=>x+1)}>重新讀取</button></p>:!visible.length?<p>這一天尚無回報。</p>:<ul className="anx-record-list">{visible.map(row=>{
  const owner=reportOwner(row.arrangement_snapshot);
  return <li key={row.id} className="anx-panel anx-link-surface"><a className="anx-entry-link" aria-label={`至${ownerLabels[owner]}查看：${row.arrangement_snapshot.title}`} href={careHref({view:owner,space:profile,date:row.scheduled_date,item:row.arrangement_id})}/><h3>{row.arrangement_snapshot.title}</h3><p>{row.status==="completed"?"已回報完成":row.status==="not_done"?"今天未執行":"稍後回報"}</p>{row.notes&&<p className="care-note-text">{row.notes}</p>}<ScheduleReportTimes report={row}/><p className="anx-form-help">回報版本 {row.version} · 查看{ownerLabels[owner]}</p></li>;
 })}</ul>}</details>;
}
