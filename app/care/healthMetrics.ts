/** Product validation is not a clinical judgement. Clinical comparisons below are preview-only. */
export const ruleVersion="2026-12-02-preview-v1";
const source=(organization:string,url:string,version:string)=>({organization,url,version,reviewedAt:"2026-12-02"});
const aha="https://www.heart.org/en/health-topics/high-blood-pressure";
const vital=source("MedlinePlus","https://medlineplus.gov/ency/article/002341.htm","2025-01-01");
const homeBP=source("國民健康署","https://health99.hpa.gov.tw/storage/pdf/materials/22360-4.pdf#page=35","照護流程與指導手冊 2025");
const severeBP=source("American Heart Association",aha+"/understanding-blood-pressure-readings/when-to-call-911-for-high-blood-pressure","2025-08-14");
const lowBP=source("American Heart Association",aha+"/the-facts-about-high-blood-pressure/low-blood-pressure-when-blood-pressure-is-too-low/","Low Blood Pressure");
const pulse=source("American Heart Association",aha+"/the-facts-about-high-blood-pressure/all-about-heart-rate-pulse","All About Heart Rate");
const oxygen=source("MedlinePlus","https://medlineplus.gov/lab-tests/pulse-oximetry/","Pulse Oximetry");
const oximeter=source("FDA","https://www.fda.gov/consumers/consumer-updates/pulse-oximeter-basics","Pulse Oximeter Basics");
const diabetes=source("American Diabetes Association","https://doi.org/10.2337/dc26-S006","Standards of Care in Diabetes—2026 §6");
const dka=source("CDC","https://www.cdc.gov/diabetes/about/diabetic-ketoacidosis.html","2024-05-15");
const glucose=source("NIDDK","https://www.niddk.nih.gov/health-information/diabetes/overview/tests-diagnosis","Diabetes Tests & Diagnosis");
const fever=source("NHS","https://www.nhs.uk/symptoms/fever-in-adults/","2026-10-19");
const hypothermia=source("NHS","https://www.nhs.uk/conditions/hypothermia/","2023-06-09");

export const metrics={
  blood_pressure:{label:"血壓",unit:"mmHg",units:["mmHg"],fields:["收縮壓","舒張壓"],precision:0,contexts:["resting"],reference:"非孕成人靜息居家量測：高值與低值分開比較；單次紀錄不等於診斷。",sources:[homeBP,severeBP,lowBP]},
  pulse:{label:"心跳",unit:"bpm",units:["bpm"],fields:["每分鐘心跳數"],precision:2,contexts:["resting","exercise","sleep"],reference:"一般成人靜息 60–100 bpm；運動、睡眠、藥物與個人情況可能不同。",sources:[pulse]},
  weight:{label:"體重",unit:"kg",units:["kg"],fields:["體重"],precision:3,contexts:[],reference:"沒有通用的正常公斤範圍。",sources:[source("國民健康署","https://www.hpa.gov.tw/Pages/Detail.aspx?nodeid=542&pid=9736","成人健康體重對照表")]},
  oxygen_saturation:{label:"血氧",unit:"%",units:["%"],fields:["血氧飽和度"],precision:2,contexts:["resting"],reference:"一般參考 95–100%；慢性心肺疾病、海拔及儀器誤差須另考量。",sources:[oxygen,oximeter]},
  blood_glucose:{label:"血糖",unit:"mg/dL",units:["mg/dL","mmol/L"],fields:["血糖值"],precision:3,contexts:["fasting","before_meal","after_meal","random","other"],reference:"空腹篩檢與居家量測不能互相替代；餐前、餐後及隨機不可套用空腹分類。持續高值或酮酸中毒症狀請參考 CDC 指引；單筆讀值不判定持續高血糖。",sources:[glucose,diabetes,dka]},
  temperature:{label:"體溫",unit:"°C",units:["°C","°F"],fields:["體溫"],precision:2,contexts:["oral","ear","forehead","armpit","rectal","other"],reference:"量測部位不可混用；本預覽只以口溫示範成人發燒提示、肛溫示範需確認的低核心體溫。",sources:[vital,fever,hypothermia]},
  respiratory_rate:{label:"呼吸頻率",unit:"次/分",units:["次/分"],fields:["每分鐘呼吸次數"],precision:2,contexts:["resting","exercise","sleep"],reference:"一般成人靜息 12–18 次/分；無通用的自動緊急數值門檻。",sources:[vital]},
} as const;
export type Metric=keyof typeof metrics;
export type NumericValue={systolic:number;diastolic:number}|{value:number};
export type MeasurementValue=NumericValue|{unavailable:true};
export type Quality="VALID"|"UNVERIFIED"|"FAILED";
export type ReferenceStatus="NOT_ASSESSED"|"IN_REFERENCE"|"OUT_OF_REFERENCE";
export type ClinicalStatus="NOT_ASSESSED"|"NO_ALERT_MATCH"|"CLINICAL_ALERT";
export type Assessment={reference:ReferenceStatus;clinical:ClinicalStatus;labels:string[];notice?:string;source?:string;emergency?:boolean};
export type MeasurementInput={measurement_type:Metric;unit:string;measured_at:string;value:MeasurementValue;quality?:Quality;context?:string;device_note?:string;original?:string[];confirmed?:boolean;adult_example?:boolean};
export type HealthDetails={quality:Quality;original:string[];normalized:NumericValue|null;context:string;source:"manual";device_note:string;confirmed_at:string|null;rule_version:string;assessment:Assessment;assessment_mode:"record_only"|"demo"};
export const contextLabels:Record<string,string>={unknown:"未指定",resting:"安靜／靜息",exercise:"活動中或活動後",sleep:"睡眠",fasting:"空腹至少 8 小時",before_meal:"餐前",after_meal:"餐後",random:"隨機",oral:"口溫",ear:"耳溫",forehead:"額溫",armpit:"腋溫",rectal:"肛溫",other:"其他"};
const unassessed=():Assessment=>({reference:"NOT_ASSESSED",clinical:"NOT_ASSESSED",labels:[]});

export function parseHealthNumber(raw:string,precision:number):{value:number;original:string}|{error:string}{
  const original=raw.trim().replace(/[０-９．，]/gu,c=>c==="．"?".":c==="，"?",":String(c.charCodeAt(0)-0xff10)).replace(",",".");
  if(!original)return {error:"請填寫量測數值。"};
  if(!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(original))return {error:"請只輸入數字與一個小數點，不含單位。"};
  const [whole,fraction=""]=original.split(".");
  // Technical precision/size, never a physiological range.
  if(fraction.length>precision)return {error:precision===0?"請輸入整數。":`最多支援 ${precision} 位小數，不會自動四捨五入。`};
  if(whole.replace(/^0+/,"").length>8||!Number.isFinite(Number(original))||original.length>32)return {error:"數值超出可儲存的格式大小，請核對原始量測。"};
  return {value:Number(original),original};
}
const isObject=(input:unknown):input is Record<string,unknown>=>Boolean(input&&typeof input==="object"&&!Array.isArray(input));
const withinFormat=(n:unknown,precision:number)=>typeof n==="number"&&"value" in parseHealthNumber(String(n),precision);
export function inspectMeasurement(input:MeasurementInput,now=new Date()):{state:"VALID"|"SUSPECTED_INPUT_ERROR"|"INVALID";message?:string}{
  const config=Object.hasOwn(metrics,input.measurement_type)?metrics[input.measurement_type]:undefined;
  if(!config||!(config.units as readonly string[]).includes(input.unit))return {state:"INVALID",message:"請選擇此指標支援的量測單位。"};
  const day=input.measured_at.slice(0,10),calendar=new Date(day+"T12:00:00Z"),time=new Date(input.measured_at);
  if(!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(input.measured_at)||!Number.isFinite(time.getTime())||!Number.isFinite(calendar.getTime())||calendar.toISOString().slice(0,10)!==day||time.getTime()>now.getTime()||time.getUTCFullYear()<1800)return {state:"INVALID",message:"請填寫有效的量測時間，不可晚於現在。"};
  if(input.context!==undefined&&input.context!=="unknown"&&!(config.contexts as readonly string[]).includes(input.context))return {state:"INVALID",message:"請選擇有效的量測情境。"};
  if(input.quality!==undefined&&!["VALID","UNVERIFIED","FAILED"].includes(input.quality))return {state:"INVALID",message:"請選擇有效的紀錄類型。"};
  if(input.device_note!==undefined&&(typeof input.device_note!=="string"||input.device_note.length>300))return {state:"INVALID",message:"儀器顯示最多可記錄 300 字。"};
  const value:unknown=input.value;
  if(!isObject(value))return {state:"INVALID",message:"請填寫量測數值。"};
  if(input.quality==="FAILED")return value.unavailable===true&&Object.keys(value).length===1&&input.original===undefined?{state:"VALID"}:{state:"INVALID",message:"量測失敗紀錄不應填入數值。"};
  const key=input.measurement_type==="blood_pressure"?["systolic","diastolic"]:["value"];
  if(key.length!==Object.keys(value).length||key.some(k=>!withinFormat(value[k],config.precision)))return {state:"INVALID",message:"請確認必要欄位、數值格式與小數位數。"};
  const numbers=key.map(k=>value[k] as number);
  if(input.original!==undefined&&(!Array.isArray(input.original)||input.original.length!==numbers.length||input.original.some((raw,i)=>{
    if(typeof raw!=="string")return true;const parsed=parseHealthNumber(raw,config.precision);
    return !("value" in parsed)||parsed.value!==numbers[i];
  })))return {state:"INVALID",message:"原始輸入與量測數值不一致。"};
  const [a,b]=numbers;
  if(input.measurement_type==="oxygen_saturation"&&a>100)return {state:"INVALID",message:"請輸入有效的血氧百分比（0–100%）。"};
  if(input.measurement_type==="weight"&&a<=0)return {state:"INVALID",message:"體重須大於 0。"};
  if(input.measurement_type==="blood_pressure"&&(a<=b||b===0||a>=1000||b>=1000))return {state:"SUSPECTED_INPUT_ERROR",message:"請核對收縮壓、舒張壓、單位和儀器顯示；這筆不能直接列為有效血壓。"};
  if(input.measurement_type==="temperature"&&(input.unit==="°C"&&a>=90&&a<=110||input.unit==="°F"&&a>=28&&a<=45))return {state:"SUSPECTED_INPUT_ERROR",message:"數值可能使用另一種溫度單位。請核對 °C／°F 及儀器顯示；系統不會自動更改。"};
  if(a===0)return {state:"SUSPECTED_INPUT_ERROR",message:"請確認儀器是否取得有效讀值；若未取得，請記為量測失敗。"};
  return {state:"VALID"};
}
export function validateMeasurement(input:MeasurementInput,now=new Date()):string|null{
  const result=inspectMeasurement(input,now);
  if(result.state==="INVALID")return result.message||"請確認量測資料。";
  if(input.quality==="UNVERIFIED")return input.confirmed===true?null:"請先確認要儲存未驗證原始紀錄。";
  if(result.state==="SUSPECTED_INPUT_ERROR")return result.message||"請核對量測。";
  return null;
}

export function normalizeValue(metric:Metric,unit:string,value:MeasurementValue):NumericValue|null {
  if("unavailable" in value)return null;
  if("systolic" in value)return value;
  return {value:metric==="temperature"&&unit==="°F"?(value.value-32)*5/9:metric==="blood_glucose"&&unit==="mmol/L"?value.value*18.018:value.value};
}
export function assessPreview(input:MeasurementInput,now=new Date()):Assessment {
  if(!input.adult_example||input.quality&&input.quality!=="VALID"||inspectMeasurement(input,now).state!=="VALID"||"unavailable" in input.value)return unassessed();
  const context=input.context;
  const out=(label:string,src:string,notice?:string):Assessment=>({reference:"OUT_OF_REFERENCE",clinical:"NO_ALERT_MATCH",labels:[label],source:src,notice});
  const alert=(label:string,src:string,notice:string,emergency=false):Assessment=>({reference:"OUT_OF_REFERENCE",clinical:"CLINICAL_ALERT",labels:[label],source:src,notice,emergency});
  const inRange=():Assessment=>({reference:"IN_REFERENCE",clinical:"NO_ALERT_MATCH",labels:[]});
  if("systolic" in input.value){
    if(context!=="resting")return unassessed();
    const {systolic:s,diastolic:d}=input.value, below=s<90||d<60;
    if(s>180||d>120){
      const result=alert("血壓讀值嚴重升高",severeBP.url,"若有胸痛、呼吸困難、突然無力／麻木、視力或說話改變，請立即求助；不要等待重測或存檔。沒有上述症狀時，至少隔 1 分鐘再量；若仍然很高，請儘速聯絡醫療人員。",true);
      if(below)result.labels.push("另有一項讀值低於參考");
      return result;
    }
    if(s>=120||d>=80){const result=out(s>=140||d>=90?"血壓讀值進一步升高":s>=130||d>=80?"血壓高於一般參考":"收縮壓偏高",homeBP.url);if(below)result.labels.push("另有一項讀值低於參考");return result;}
    return below?out("血壓低於一般參考",lowBP.url):inRange();
  }
  const a=input.value.value;
  if((input.measurement_type==="pulse"||input.measurement_type==="respiratory_rate")&&context==="resting"){
    const heart=input.measurement_type==="pulse",min=heart?60:12,max=heart?100:18;
    return a<min||a>max?out(a<min?"低於一般靜息參考":"高於一般靜息參考",heart?pulse.url:vital.url,heart?"若心跳突然明顯改變並伴胸痛、呼吸困難或昏厥，請立即求助；在台灣可撥 119。":undefined):inRange();
  }
  if(input.measurement_type==="oxygen_saturation"&&context==="resting"){
    if(a<=88)return alert("血氧讀值需要立即關注",oxygen.url,"請立即尋求醫療協助。若有嚴重呼吸困難、胸痛或意識改變，在台灣可撥 119；不要為了存檔而等待。",true);
    if(a<=92)return out("血氧讀值偏低",oxygen.url,"建議聯絡醫療人員；若有嚴重呼吸困難，請立即求助。");
    return a<95?out("低於一般血氧參考",oxygen.url,"請依儀器說明確認量測情況。"):inRange();
  }
  if(input.measurement_type==="blood_glucose"){
    if(!context||context==="unknown")return unassessed();
    const mmol=input.unit==="mmol/L";
    if(a<(mmol?3:54))return alert("血糖讀值需要立即關注",diabetes.url,"請依個人低血糖照護計畫立即處理。若意識改變、抽搐或無法安全吞嚥，請立即求助，不要等待存檔。",true);
    if(a<(mmol?3.9:70))return out("血糖讀值偏低",diabetes.url);
    if(context!=="fasting")return unassessed();
    const comparable=mmol?a*18.018:a;
    return comparable>=100?out(comparable>=126?"達空腹篩檢參考門檻":"高於空腹參考",glucose.url,"居家單次讀值不能確診。"):inRange();
  }
  if(input.measurement_type==="temperature"){
    if(context==="rectal"&&a<(input.unit==="°F"?95:35))return alert("體溫讀值需要立即關注",hypothermia.url,"若疑似低體溫，請立即尋求緊急醫療協助；在台灣可撥 119，不必等待存檔。",true);
    if(context==="oral"&&a>=(input.unit==="°F"?100.4:38))return out("達成人發燒參考",fever.url);
  }
  return unassessed();
}

export function healthDetails(input:MeasurementInput,preview=false,now=new Date()):HealthDetails{
  const quality=input.quality||"VALID";
  return {quality,original:"unavailable" in input.value?[]:input.original?.map(raw=>raw.trim())??("systolic" in input.value?[String(input.value.systolic),String(input.value.diastolic)]:[String(input.value.value)]),normalized:quality==="VALID"?normalizeValue(input.measurement_type,input.unit,input.value):null,context:input.context||"unknown",source:"manual",device_note:input.device_note?.trim()||"",confirmed_at:input.confirmed===true?now.toISOString():null,rule_version:ruleVersion,assessment:preview?assessPreview(input,now):unassessed(),assessment_mode:preview?"demo":"record_only"};
}
