"use client";
import { useEffect, useId, useRef, useState } from "react";
import { assessPreview, contextLabels, inspectMeasurement, metrics, parseHealthNumber, type Assessment, type MeasurementInput, type Metric } from "./healthMetrics";
import { fromTaipeiInput, localTimestamp } from "./part2Model";
import type { CareAppService } from "./part2Service";

type Pending={input:MeasurementInput;assessment:Assessment;check?:string};
export function MeasurementEntry({metric,service,profile,onSaved,onClose,onBusy}:{metric:Metric;service:CareAppService;profile:string;onSaved:(quality:MeasurementInput["quality"])=>void;onClose:()=>void;onBusy:(saving:boolean)=>void}){
  const config=metrics[metric],demo=service.mode==="demo",base=useId();
  const id=useRef(crypto.randomUUID()),lock=useRef(false),form=useRef<HTMLFormElement>(null),reviewHeading=useRef<HTMLHeadingElement>(null);
  const [unit,setUnit]=useState<string>(config.unit),[failed,setFailed]=useState(false),[pending,setPending]=useState<Pending|null>(null),[saving,setSaving]=useState(false),[error,setError]=useState(""),[fields,setFields]=useState<Record<string,string>>({});
  useEffect(()=>{if(pending)reviewHeading.current?.focus();},[pending]);
  const invalid=(key:string,message:string)=>{
    setFields({[key]:message});
    const field=form.current?.elements.namedItem(key);
    if(field instanceof HTMLElement)field.focus();
  };
  async function save(input:MeasurementInput){
    if(lock.current)return;
    lock.current=true;setSaving(true);onBusy(true);setError("");
    try{await service.saveMeasurement(profile,input,id.current);onSaved(input.quality);}
    catch(err){setError(err instanceof Error?err.message:"未能確認是否已儲存，請重新讀取或重試。");}
    finally{lock.current=false;setSaving(false);onBusy(false);}
  }
  function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();if(lock.current||pending)return;setError("");setFields({});
    const data=new FormData(event.currentTarget);
    let measured_at:string;
    try{measured_at=fromTaipeiInput(String(data.get("time")||""));}
    catch{invalid("time","請填寫有效的量測時間。");return;}
    if(Date.parse(measured_at)>Date.now()){invalid("time","量測時間不可晚於現在。");return;}
    const input:MeasurementInput={measurement_type:metric,unit,measured_at,value:{unavailable:true},context:String(data.get("context")||"unknown"),
      ...(demo?{adult_example:data.get("adult")==="on"}:{})};
    if(failed){input.quality="FAILED";input.device_note=String(data.get("device_note")||"");}
    else {
      const parsed=[];
      for(let i=0;i<config.fields.length;i++){
        const key=`value${i}`,result=parseHealthNumber(String(data.get(key)||""),config.precision);
        if("error" in result){invalid(key,result.error);return;}
        parsed.push(result);
      }
      input.original=parsed.map(result=>result.original);
      input.value=metric==="blood_pressure"?{systolic:parsed[0].value,diastolic:parsed[1].value}:{value:parsed[0].value};
    }
    const integrity=inspectMeasurement(input);
    if(integrity.state==="INVALID"){invalid(failed?"device_note":"value0",integrity.message||"請核對量測資料。");return;}
    const assessment=assessPreview(demo?input:{...input,adult_example:false});
    if(integrity.state==="SUSPECTED_INPUT_ERROR"||assessment.reference==="OUT_OF_REFERENCE"){
      setPending({input,assessment,check:integrity.state==="SUSPECTED_INPUT_ERROR"?integrity.message:undefined});return;
    }
    void save(input);
  }
  const problem=(key:string)=>fields[key]&&<small id={`${base}-${key}`} className="anx-field-error" role="alert">{fields[key]}</small>;
  const attrs=(key:string)=>({"aria-invalid":Boolean(fields[key]),"aria-describedby":fields[key]?`${base}-${key}`:undefined});
  return <>
    <form ref={form} className="care-profile-form" hidden={Boolean(pending)} noValidate onSubmit={submit}>
      <fieldset disabled={saving}>
        <label className="care-field"><span>紀錄類型</span><select value={failed?"failed":"reading"} onChange={e=>{setFailed(e.target.value==="failed");setFields({});}}><option value="reading">有量測數值</option><option value="failed">未取得有效量測（儀器錯誤／訊號不足）</option></select></label>
        {config.units.length>1&&<label className="care-field"><span>儀器顯示單位</span><select value={unit} onChange={e=>setUnit(e.target.value)}>{config.units.map(x=><option key={x}>{x}</option>)}</select></label>}
        {failed?<label className="care-field"><span>儀器顯示或錯誤代碼（選填）</span><input name="device_note" maxLength={300} {...attrs("device_note")}/>{problem("device_note")}</label>:
          config.fields.map((label,i)=>{const key=`value${i}`;return <label className="care-field" key={key}><span>{label} <span className="anx-measure-unit">（{unit}）</span></span><input type="text" name={key} inputMode={config.precision?"decimal":"numeric"} autoComplete="off" spellCheck={false} required {...attrs(key)}/>{problem(key)}</label>;})}
        {config.contexts.length>0&&<label className="care-field"><span>量測情境／部位（選填）</span><select name="context"><option value="unknown">未指定</option>{config.contexts.map(key=><option value={key} key={key}>{contextLabels[key]}</option>)}</select></label>}
        <label className="care-field"><span>量測時間（台灣時間）</span><input type="datetime-local" name="time" required max={localTimestamp()} defaultValue={localTimestamp()} {...attrs("time")}/>{problem("time")}</label>
        {demo&&config.contexts.length>0&&!failed&&<label className="anx-confirm-label"><input type="checkbox" name="adult"/>套用非孕成人測試情境（不含個人醫療目標）</label>}
      </fieldset>
      <div className="care-form-actions"><button type="button" className="care-button care-button-secondary" disabled={saving} onClick={onClose}>取消</button><button className="care-button" type="submit" disabled={saving}>{saving?"儲存中…":"儲存量測紀錄"}</button></div>
    </form>
    {pending&&<section aria-labelledby={`${base}-review`} className="anx-health-review" data-status={pending.assessment.clinical==="CLINICAL_ALERT"?"alert":pending.check?"unverified":"review"}>
      <h3 id={`${base}-review`} ref={reviewHeading} tabIndex={-1}>{pending.check?"請核對量測資料":pending.assessment.clinical==="CLINICAL_ALERT"?"此數值需要立即關注":"確認量測數值"}</h3>
      <p className="anx-measure-value">{pending.input.original?.join(" / ")} <span>{pending.input.unit}</span></p>
      {pending.check?<p>{pending.check} 若無法核實，可以保留為未驗證原始紀錄；不納入平均或趨勢。</p>:<>
        <p>{pending.assessment.labels.join("；")}。請確認與儀器顯示一致。確認輸入不代表醫療人員已確認。</p>
        {pending.assessment.notice&&<p role={pending.assessment.clinical==="CLINICAL_ALERT"?"alert":undefined}>{pending.assessment.notice}</p>}
        {pending.assessment.emergency&&<p>若需緊急救護，台灣可撥 119；其他地區請使用當地緊急電話。</p>}
        {pending.assessment.source&&<a href={pending.assessment.source} target="_blank" rel="noreferrer">查看官方安全指引</a>}
        <p className="anx-form-help">合成預覽・臨床規則尚待醫療專業審核。</p>
      </>}
      <div className="care-form-actions"><button type="button" className="care-button care-button-secondary" disabled={saving} onClick={()=>{setPending(null);setError("");requestAnimationFrame(()=>form.current?.querySelector<HTMLInputElement>('input[name="value0"]')?.focus());}}>返回修改</button><button type="button" className="care-button" disabled={saving} onClick={()=>void save({...pending.input,confirmed:true,quality:pending.check?"UNVERIFIED":"VALID"})}>{saving?"儲存中…":pending.check?"保留未驗證原始紀錄":"確認數值並儲存"}</button></div>
    </section>}
    {error&&<p className="care-notice care-notice-error" role="alert">{error}</p>}
  </>;
}
