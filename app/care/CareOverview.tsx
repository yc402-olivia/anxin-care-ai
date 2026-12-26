"use client";
import { useEffect, useState, type ComponentProps } from "react";
import { AppIcon, ElderOverview, MetricCard } from "./AppDesign";
import { DashboardPanelTitle, DashboardStat } from "./DashboardPanels";
import { CareSchedulePage } from "./CareSchedulePage";
import { MeasurementChart } from "./HealthDataPage";
import { latestMeasurement } from "./overviewModel";
import { careHref } from "./careRoute";
import { eligibleMeasurements, metrics, type Measurement, type Metric } from "./part2Model";

const dashboardMetrics:Metric[]=["blood_pressure","oxygen_saturation","pulse","weight"];
type OverviewProps=Omit<ComponentProps<typeof ElderOverview>,"todayTasks"> & {
  measurementRevision?:number;
  schedule:Omit<ComponentProps<typeof CareSchedulePage>,"mode"|"homePanels">;
};
export function CareOverview({measurementRevision=0,schedule,...header}:OverviewProps){
  const {service}=schedule;
  const {profile}=header;
  const healthHref=(metric:Metric)=>careHref({view:"health",space:profile.id,metric});
  const [rows,setRows]=useState<Measurement[]>([]),[status,setStatus]=useState("loading"),[error,setError]=useState(""),[reload,setReload]=useState(0);
  useEffect(()=>{
    let active=true;setStatus("loading");setRows([]);setError("");
    void Promise.all(dashboardMetrics.map(metric=>service.measurements(profile.id,metric)))
      .then(result=>{if(active){setRows(eligibleMeasurements(result.flat(),profile.id));setStatus("ready");}})
      .catch(()=>{if(active){setStatus("error");setError("無法讀取健康數據，請重新讀取。");}});
    return()=>{active=false;};
  },[service,profile.id,reload,measurementRevision]);
  const latest=dashboardMetrics.map(metric=>({metric,row:status==="ready"?latestMeasurement(rows,profile.id,metric):null}));
  const filled=latest.filter(item=>item.row!==null).length;
  const stateNotice=status==="loading"?<p role="status">讀取健康數據中…</p>:status==="error"?<div role="alert"><p>{error}</p><button type="button" className="care-text-button" onClick={()=>setReload(x=>x+1)}>重新讀取</button></div>:null;
  const health=<section className="anx-panel anx-health" aria-labelledby="anx-health-title">
    <header className="anx-panel-heading"><h2 id="anx-health-title"><AppIcon name="chart"/>健康指標 <small>（最近一次）</small></h2></header>
    {stateNotice||<div className="anx-health-grid">{latest.map(({metric,row})=><MetricCard key={metric} metric={metric} label={metrics[metric].label} row={row} unit={metric==="pulse"?"bpm":metrics[metric].unit} href={healthHref(metric)}/>)}</div>}
  </section>;
  const trend=<section className={`anx-panel anx-overview-trend${status==="ready"?" anx-link-surface":""}`} aria-labelledby="anx-overview-trend">
    {status==="ready"&&<a className="anx-entry-link" aria-label="查看血壓趨勢詳情" href={healthHref("blood_pressure")}/>}
    <header className="anx-panel-heading"><h2 id="anx-overview-trend"><DashboardPanelTitle kind="chart">血壓趨勢</DashboardPanelTitle></h2><div className="anx-trend-range"><span>7 天</span>{status==="ready"&&<AppIcon name="arrow"/>}</div></header>
    {stateNotice||<MeasurementChart rows={rows.filter(row=>row.measurement_type==="blood_pressure")} metric="blood_pressure" compact/>}
  </section>;
  return <ElderOverview {...header} todayTasks={<CareSchedulePage {...schedule} mode="home" homePanels={{
    healthStat:<DashboardStat tone="blue" label="健康紀錄" value={status==="loading"?"讀取中":status==="error"?"無法讀取":filled} suffix={status==="ready"?"項指標":undefined} note={status==="ready"?(filled?"最近七天有量測紀錄":"最近七天尚無量測"):"只顯示已儲存的量測紀錄"} href={status==="ready"?healthHref("blood_pressure"):undefined}/>,health,trend,
  }}/>}/>;
}
