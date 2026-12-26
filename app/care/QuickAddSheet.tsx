"use client";
import { useEffect, useRef, useState } from "react";
import { AppIcon, RecipientMark } from "./AppDesign";
import { CareSchedulePage } from "./CareSchedulePage";
import { CareDialog } from "./components";
import { RecordEditor } from "./CareRecordsPage";
import { primaryMetrics, extraMetrics } from "./HealthDataPage";
import { MeasurementEntry } from "./MeasurementEntry";
import { metrics, taipeiDay, type Metric, type SpaceContext } from "./part2Model";
import type { CareAppService } from "./part2Service";

const choices = [
  ["food","飲食","utensils"], ["medication","用藥","pill"], ["sleep","睡眠","sleep"],
  ["activity","活動","walk"], ["health","健康","vitals"], ["other","其他","notebook"],
] as const;
const options = {
  food:[["meal","早餐"],["meal","午餐"],["meal","晚餐"],["meal","點心"],["water","喝水"],["meals","食慾觀察"]],
  sleep:[["sleep","睡眠"],["sleep","午睡"],["sleep","休息"]],
  activity:[["activity","日常活動"],["activity","散步"],["activity","復健"],["activity","活動協助"]],
  other:[["toilet","如廁"],["emotion","情緒與互動"],["general","日常觀察"],["other","其他備註"]],
  discomfort:[["discomfort","身體不適"],["discomfort","疼痛"]],
  incident:[["incident","跌倒或異常事件"]],
} as const;
type Choice = typeof choices[number][0] | "discomfort" | "incident";

export function QuickAddSheet({profile,name,service,context,onClose,onSaved}:{
  profile:string; name:string; service:CareAppService; context:SpaceContext; onClose:()=>void;
  onSaved:(kind:"note"|"measurement"|"report",message:string)=>void;
}) {
  const [choice,setChoice]=useState<Choice|null>(null);
  const [metric,setMetric]=useState<Metric|null>(null);
  const [saving,setSaving]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const subject=useRef<HTMLDivElement>(null);
  const hasInput=useRef(false);
  const start=useRef<number|null>(null);
  const [discard,setDiscard]=useState<"close"|"back"|null>(null);
  const close=()=>{if(!saving){if(hasInput.current)setDiscard("close");else onClose();}};
  const back=()=>{
    if(saving)return;
    if(hasInput.current){setDiscard("back");return;}
    hasInput.current=false;
    if(metric)setMetric(null);
    else setChoice(choice==="incident"||choice==="discomfort"?"health":null);
  };
  const title=metric?"新增"+metrics[metric].label+"量測":choice==="medication"?"今日用藥回報":
    choice==="health"?"健康紀錄":choice==="incident"?"跌倒或異常事件":choice==="discomfort"?"身體不適或疼痛":
    choice?"新增"+choices.find(([id])=>id===choice)?.[1]+"紀錄":"新增紀錄";
  useEffect(()=>{
    const dialog=subject.current?.closest("dialog");
    subject.current?.closest(".care-dialog-body")?.scrollTo(0,0);
    dialog?.querySelector("button")?.focus({preventScroll:true});
  },[choice,metric]);
  if(!context.can_contribute||context.elderly_profile_id!==profile)return null;
  return <CareDialog title={title} className="anx-quick-sheet" busy={saving} closeLabel="關閉新增紀錄" onClose={close} dismissible>
    <div ref={subject} className="family-subject" onTouchStart={e=>{start.current=e.touches[0].clientY;}}
      onTouchEnd={e=>{if(start.current!==null&&e.changedTouches[0].clientY-start.current>72)close();start.current=null;}}>
      <RecipientMark name={name}/><strong>{name}</strong>
      {choice&&<button type="button" className="care-text-button" disabled={saving} onClick={back}><AppIcon name="back"/>上一步</button>}
    </div>
    <div onChangeCapture={event=>{if((event.target as HTMLElement).closest("dialog")===subject.current?.closest("dialog"))hasInput.current=true;}}>
    {!choice?<div className="family-actions">
      {choices.map(([id,label,icon])=><button type="button" key={id} data-tone={id} onClick={()=>setChoice(id)}>
        <span><AppIcon name={icon}/></span>{label}
      </button>)}
    </div>:choice==="medication"?
      <CareSchedulePage mode="medication" profile={profile} service={service} context={context} quickReport={()=>onSaved("report","用藥回報已儲存。")}/>
    :choice!=="health"?
      <RecordEditor record={null} group={choice==="food"?"food":"other"} options={options[choice]} day={taipeiDay()}
        profile={profile} service={service} onBusy={setSaving} onClose={back} onSaved={()=>onSaved("note","已新增照護紀錄。")}/>
    :metric?<MeasurementEntry metric={metric} profile={profile} service={service} onBusy={setSaving} onClose={back}
      onSaved={quality=>onSaved("measurement",quality==="UNVERIFIED"?"已保留未驗證原始紀錄，未納入趨勢。":quality==="FAILED"?"量測失敗紀錄已儲存。":"量測紀錄已儲存。")}/>
    :<>
      <div className="anx-quick-grid">{(expanded?[...primaryMetrics,...extraMetrics]:primaryMetrics).map(key=>
        <button type="button" key={key} onClick={()=>setMetric(key)}>{metrics[key].label}<AppIcon name="arrow"/></button>)}</div>
      <button type="button" className="care-text-button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?"收合量測項目":"更多量測"}</button>
      <div className="family-list">
        <button type="button" onClick={()=>setChoice("discomfort")}><AppIcon name="heart"/>身體不適或疼痛<AppIcon name="arrow"/></button>
        <button type="button" onClick={()=>setChoice("incident")}><AppIcon name="alert"/>跌倒或異常事件<AppIcon name="arrow"/></button>
      </div>
    </>}
    </div>
    {discard&&<CareDialog title="要放棄這次輸入嗎？" closeLabel="返回表單" onClose={()=>setDiscard(null)}>
      <p>這筆紀錄還沒儲存。</p>
      <div className="care-form-actions">
        <button type="button" className="care-button care-button-secondary" onClick={()=>{
          hasInput.current=false;
          setDiscard(null);
          if(discard==="close")onClose();else back();
        }}>放棄輸入</button>
        <button type="button" className="care-button" onClick={()=>setDiscard(null)}>繼續填寫</button>
      </div>
    </CareDialog>}
  </CareDialog>;
}
