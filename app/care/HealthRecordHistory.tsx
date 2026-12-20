import { useEffect, useState } from "react";
import { careHref } from "./careRoute";
import { healthMetrics } from "./HealthDataPage";
import { MeasurementSummary } from "./MeasurementSummary";
import { eligibleMeasurements, metrics, shiftDay, taipeiDay, type Measurement } from "./part2Model";
import type { CareAppService } from "./part2Service";

/** A read-only projection of the measurements already owned by Health Records. */
export function HealthRecordHistory({service,profile,day}:{service:CareAppService;profile:string;day:string}){
  const [expanded,setExpanded]=useState(false),[state,setState]=useState("idle"),[rows,setRows]=useState<Measurement[]>([]),[reload,setReload]=useState(0);
  const inRange=day>=shiftDay(taipeiDay(),-6);
  useEffect(()=>{
    if(!expanded||!inRange)return;
    let current=true;
    setRows([]);setState("loading");
    void Promise.all(healthMetrics.map(metric=>service.measurements(profile,metric))).then(results=>{
      if(current){
        setRows(eligibleMeasurements(results.flat(),profile).filter(row=>taipeiDay(new Date(row.measured_at))===day).sort((a,b)=>Date.parse(b.measured_at)-Date.parse(a.measured_at)));
        setState("ready");
      }
    }).catch(()=>{if(current)setState("error");});
    return()=>{current=false;};
  },[expanded,inRange,service,profile,day,reload]);
  return <details className="anx-schedule-records" onToggle={event=>setExpanded(event.currentTarget.open)}>
    <summary>健康量測歷史</summary>
    {!inRange?<p>目前僅可查看最近七天的量測。</p>:state==="error"?<p role="alert">無法讀取量測。 <button type="button" className="care-text-button" onClick={()=>setReload(x=>x+1)}>重新讀取</button></p>:state!=="ready"?<p role="status">讀取量測中…</p>:!rows.length?<p>這一天沒有可顯示的量測。</p>:<ul className="anx-record-list">{rows.map(row=>{
      const metric=metrics[row.measurement_type];
      return <li key={row.id} className="anx-panel anx-link-surface"><a className="anx-entry-link" href={careHref({view:"health",space:profile,metric:row.measurement_type,item:row.id,date:day})} aria-label={`在健康紀錄查看${metric.label}：${row.measured_at}`}/><h3>{metric.label}</h3><MeasurementSummary row={row} unit={metric.unit}/></li>;
    })}</ul>}
  </details>;
}
