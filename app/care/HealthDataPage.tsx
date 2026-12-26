"use client";
import { useEffect, useRef, useState } from "react";
import { AppIcon } from "./AppDesign";
import { CareDialog } from "./components";
import { MeasurementSummary } from "./MeasurementSummary";
import { latestMeasurement } from "./overviewModel";
import { writeCareRoute } from "./careRoute";
import { eligibleMeasurements, localTimestamp, measurementSeries, metrics, type Measurement, type Metric, type SpaceContext } from "./part2Model";
import { MeasurementEntry } from "./MeasurementEntry";
import { latestValue } from "./overviewModel";
import type { CareAppService } from "./part2Service";
export function MeasurementChart({rows,metric,compact=false}:{rows:Measurement[];metric:Metric;compact?:boolean}){
  const series=measurementSeries(rows,metric),dual=metric==="blood_pressure";
  if(!series.count)return <p className="anx-empty-copy">{series.excluded?"沒有可納入趨勢的有效量測。":"最近七天尚無此指標的量測紀錄。"}</p>;
  const values=series.samples.flatMap(({value})=>"systolic" in value?[value.systolic,value.diastolic]:[value.value]);
  let low=Infinity,high=-Infinity;
  for(const value of values){low=Math.min(low,value);high=Math.max(high,value);}
  const pad=Math.max(dual?5:metric==="temperature"?0.2:1,(high-low)*0.06);
  const min=metric==="temperature"?low-pad:Math.max(0,low-pad),max=metric==="oxygen_saturation"?Math.min(100,high+pad):high+pad;
  const x=(i:number)=>44+i*(compact?88:39),y=(value:number)=>18+(max-value)/(max-min||1)*(compact?130:175);
  const ticks=new Intl.NumberFormat("zh-TW",{maximumFractionDigits:1,notation:"compact"});
  const path=(secondary=false)=>{let gap=true;return series.points.map((p,i)=>{const value=secondary?p.secondary:p.primary;if(value===null){gap=true;return "";}const command=gap?"M":"L";gap=false;return `${command}${x(i)},${y(value)}`;}).join(" ");};
  const reading=(row:Measurement)=>`${localTimestamp(new Date(row.measured_at)).replace("T"," ")} · ${latestValue(row)} ${row.unit}${row.details?.assessment?.labels?.length?` · ${row.details.assessment.labels.join("；")}`:""}`;
  return <><div className={compact?"anx-chart-visual is-compact":"anx-chart-visual"}><svg className="anx-health-chart" viewBox={compact?"0 0 600 181":"0 0 310 236"} role="img" aria-label={`最近七天${metrics[metric].label}折線圖，詳細量測可展開下方數據表`}>
    {Array.from({length:6},(_,i)=>{const value=min+(max-min)*i/5;return <g key={i}><line x1="40" x2={compact?590:290} y1={y(value)} y2={y(value)} className="anx-grid-line"/><text x="33" y={y(value)+4} textAnchor="end">{ticks.format(value)}</text></g>;})}
    <path d={path()} className="anx-chart-primary"/>{dual&&<path d={path(true)} className="anx-chart-secondary"/>}
    {series.points.map((p,i)=><text key={p.day} x={x(i)} y={compact?174:222} textAnchor="middle">{Number(p.day.slice(5,7))}/{Number(p.day.slice(8))}</text>)}
    {series.samples.map(({row,value,day})=>{
      const flags=row.details?.assessment,marker=flags?.clinical==="CLINICAL_ALERT"?"alert":flags?.reference==="OUT_OF_REFERENCE"?"review":undefined;
      const hour=Number(localTimestamp(new Date(row.measured_at)).slice(11,13)),cx=x(series.days.indexOf(day))+(hour-12)*0.33;
      return <g key={row.id} data-health-point={marker}>
        <circle cx={cx} cy={y("systolic" in value?value.systolic:value.value)} r={marker?5:3.5} className="anx-chart-primary-dot"><title>{reading(row)}</title></circle>
        {"diastolic" in value&&<circle cx={cx} cy={y(value.diastolic)} r={marker?5:3.5} className="anx-chart-secondary-dot"><title>{reading(row)}</title></circle>}
      </g>;
    })}
  </svg><div className="anx-chart-legend"><span><i />{dual?"收縮壓":metrics[metric].label}</span>{dual&&<span><i className="is-blue" />舒張壓</span>}</div></div>
  <details className="anx-chart-table"><summary>查看數據表</summary><table><caption>折線是每日平均，標記是原始量測。共 {series.count} 筆，統計以 {metrics[metric].unit} 計算。</caption><thead><tr><th scope="col">量測時間與原始讀值</th></tr></thead><tbody>{series.samples.map(item=><tr key={item.row.id}><td>{reading(item.row)}</td></tr>)}</tbody></table></details></>;
}
export const primaryMetrics:Metric[]=["blood_pressure","blood_glucose","pulse","temperature"];
export const extraMetrics:Metric[]=["oxygen_saturation","weight","respiratory_rate"];
export const healthMetrics=[...primaryMetrics,...extraMetrics];
export function HealthDataPage({ measurementRevision=0, service, profile, context, initialMetric="blood_pressure",initialItem }: {measurementRevision?:number;service:CareAppService;profile:string;context:SpaceContext|null;initialMetric?:Metric;initialItem?:string}) {
  const [expanded,setExpanded]=useState(extraMetrics.includes(initialMetric));
  const [metric,setMetric]=useState<Metric>(initialMetric),[rows,setRows]=useState<Measurement[]>([]),[status,setStatus]=useState("loading"),[error,setError]=useState(""),[reload,setReload]=useState(0),[editor,setEditor]=useState(false),[notice,setNotice]=useState("");
  const [target,setTarget]=useState(initialItem);
  const [entryBusy,setEntryBusy]=useState(false);
  const targetRow=useRef<HTMLLIElement>(null);
  useEffect(()=>{if(status==="ready"&&targetRow.current){targetRow.current.focus({preventScroll:true});targetRow.current.scrollIntoView({block:"nearest"});}},[status,target]);
  useEffect(()=>{
    let cancelled=false;
    void service.measurements(profile,metric).then(data=>{
      if(!cancelled){setRows(eligibleMeasurements(data,profile).filter(row=>row.measurement_type===metric));setStatus("ready");}
    }).catch(err=>{if(!cancelled){setError(err instanceof Error?err.message:"無法讀取量測。");setStatus("error");}});
    return()=>{cancelled=true;};
  },[service,profile,metric,reload,measurementRevision]);
  const retry=()=>{setStatus("loading");setError("");setReload(x=>x+1);};
  const latest=latestMeasurement(rows,profile,metric),series=measurementSeries(rows,metric);
  const unit=metric==="pulse"?"次/分":metrics[metric].unit;
  return <section className="anx-health-page" data-metric={metric}>
    <div className="anx-metric-tabs" role="group" aria-label="健康指標">{(expanded?healthMetrics:primaryMetrics).map(key=><button type="button" key={key} data-metric={key} aria-pressed={metric===key} onClick={()=>{if(key===metric)return;setStatus("loading");setError("");setMetric(key);setTarget(undefined);setNotice("");writeCareRoute({view:"health",space:profile,metric:key},true);}}><AppIcon name={key==="blood_pressure"?"heart":key==="weight"?"chart":"activity"}/>{metrics[key].label}</button>)}</div>
    <button type="button" className="care-text-button family-expand" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?"收合量測項目":"更多量測"}</button>
    <div className="anx-health-layout"><div className="anx-health-reading-column"><section className="anx-panel anx-latest-measure" aria-labelledby="anx-latest-measure-title">
      <div className="anx-panel-heading"><div className="anx-measure-heading"><span className="anx-measure-symbol"><AppIcon name={metric==="blood_pressure"?"heart":metric==="weight"?"chart":"activity"}/></span><h2 id="anx-latest-measure-title">最近 7 天最新量測</h2></div></div>
      {notice&&<p role="status" className="care-notice">{notice}</p>}
      {status==="loading"?<p role="status">正在讀取健康數據…</p>:error?<div role="alert"><p>{error}</p><button type="button" className="care-text-button" onClick={retry}>重新讀取</button></div>:<>
        <MeasurementSummary row={latest} unit={unit} />
        {!latest&&<p className="anx-form-help">最近 7 天沒有{metrics[metric].label}紀錄。{context?.can_contribute?"點「新增量測紀錄」，填入量測時間和讀值。":""}</p>}
      </>}
      {context?.can_contribute&&<button type="button" className="care-button anx-measure-add" onClick={()=>setEditor(true)}><AppIcon name="plus" />新增量測紀錄</button>}
    </section><details className="anx-health-references"><summary>參考範圍說明</summary><p>{metrics[metric].reference}</p><p>一般參考不等於個人照護目標。自動提示僅在符合情境的合成預覽中測試，尚待醫療專業審核。</p><ul>{metrics[metric].sources.map(source=><li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.organization} · {source.version}</a></li>)}</ul></details></div>
    {status==="ready"&&latest&&<section className="anx-panel anx-chart-card" aria-labelledby="anx-measure-trend-title">
      <header><h2 id="anx-measure-trend-title" className="anx-trend-title">最近 7 天趨勢</h2><p>平均：{series.count?<strong>{metric==="blood_pressure"?`${series.average} / ${series.secondaryAverage}`:series.average} {unit}</strong>:"—"} · {series.count} 筆有效量測{series.excluded>0?` · ${series.excluded} 筆未納入`:""}</p></header>
      <MeasurementChart rows={rows} metric={metric}/>
    </section>}</div>
    {status==="ready"&&target&&!rows.some(row=>row.id===target)&&<p role="alert" className="care-notice care-notice-error">找不到此量測，可能超過目前可讀取的七天範圍或沒有存取權限。</p>}
    {status==="ready"&&rows.length>0&&<section className="anx-measure-history"><h2>近期量測紀錄</h2><ul className="anx-record-list">{rows.map(row=><li className="anx-panel" key={row.id} ref={target===row.id?targetRow:undefined} data-schedule-target={row.id===target?true:undefined} tabIndex={row.id===target?-1:undefined}><MeasurementSummary row={row} unit={unit}/></li>)}</ul></section>}
    {editor&&<CareDialog title={`新增${metrics[metric].label}量測`} closeLabel="關閉量測表單" busy={entryBusy} onClose={()=>setEditor(false)}><MeasurementEntry metric={metric} service={service} profile={profile} onClose={()=>setEditor(false)} onBusy={setEntryBusy} onSaved={quality=>{setEditor(false);setNotice(quality==="UNVERIFIED"?"已保留未驗證原始紀錄，未納入趨勢。":quality==="FAILED"?"量測失敗紀錄已儲存。":"量測紀錄已儲存。");retry();}} /></CareDialog>}
  </section>;
}
