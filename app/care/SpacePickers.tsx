import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown } from "lucide-react";
import { elderRelationshipOptions, type CreationDraft } from "./creation";
import { calendarDate, validateBasicProfile } from "./profiles";

const pad = (n:number) => String(n).padStart(2,"0");
const row = 44;
function Wheel({label,min,max,value,change,loop=false}:{
  label:string;min:number;max:number;value:number;change:(v:number)=>void;loop?:boolean;
}) {
  const el=useRef<HTMLDivElement>(null);
  const count=max-min+1;
  const cyclic=loop && count>1;
  const offset=cyclic?count*4:0;
  const position=offset+value-min;
  const numberAt=(i:number)=>min+((i%count)+count)%count;
  useLayoutEffect(()=>{
    const wheel=el.current;
    if(!wheel)return;
    const index=Math.round(wheel.scrollTop/row);
    if(numberAt(index)!==value || (cyclic && (index<count || index>=8*count))) {
      wheel.scrollTop=position*row;
    }
  },[position,count,cyclic]);
  useEffect(()=>{
    const wheel=el.current;
    if(!wheel || !cyclic)return;
    // Recenter after snapping, without interrupting a touch gesture.
    let timer:number;
    function settle(){
      window.clearTimeout(timer);
      timer=window.setTimeout(()=>{
        if(!wheel)return;
        const index=Math.round(wheel.scrollTop/row);
        if(index<offset || index>=offset+count)wheel.scrollTop=(offset+index%count)*row;
      },180);
    }
    wheel.addEventListener("scroll",settle);
    return ()=>{window.clearTimeout(timer);wheel.removeEventListener("scroll",settle);};
  },[cyclic,count,offset]);
  return <div className="date-wheel" ref={el} role="spinbutton" tabIndex={0} data-position={position}
    aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
    onKeyDown={e=>{
      const keys:Record<string,number>={ArrowDown:value+1,ArrowUp:value-1,Home:min,End:max,PageDown:value+10,PageUp:value-10};
      if(!Object.hasOwn(keys,e.key))return;
      e.preventDefault();
      change(cyclic?numberAt(keys[e.key]-min):Math.max(min,Math.min(max,keys[e.key])));
    }}
    onScroll={e=>{
      const index=Math.round(e.currentTarget.scrollTop/row);
      const next=cyclic?numberAt(index):Math.max(min,Math.min(max,min+index));
      if(next!==value)change(next);
    }}>
    {Array.from({length:count*(cyclic?9:1)},(_,i)=>{
      const n=numberAt(i);
      return <div key={i} aria-hidden="true" data-current={n===value} onClick={()=>{
        if(el.current)el.current.scrollTop=i*row;
        change(n);
      }}>{pad(n)}</div>;
    })}
  </div>;
}

function Birthday({value,choose}:{value:string;choose:(s:string)=>void}) {
  const [todayY,todayM,todayD]=calendarDate().split("-").map(Number);
  const [[year,month,day],setDate]=useState(()=>(value || "1960-01-01").split("-").map(Number));
  const monthMax=year===todayY?todayM:12;
  const dayMax=year===todayY && month===todayM?todayD:new Date(year,month,0).getDate();
  function update(index:number,next:number){
    setDate(prev=>{
      const parts=[...prev];parts[index]=next;
      const y=parts[0],m=Math.min(parts[1],y===todayY?todayM:12);
      return [y,m,Math.min(parts[2],y===todayY && m===todayM?todayD:new Date(y,m,0).getDate())];
    });
  }
  return <>
    <div className="date-labels"><span>年</span><span>月</span><span>日</span></div>
    <div className="date-wheels">
      <Wheel label="年" min={1800} max={todayY} value={year} change={n=>update(0,n)}/>
      <Wheel loop label="月" min={1} max={monthMax} value={month} change={n=>update(1,n)}/>
      <Wheel loop label="日" min={1} max={dayMax} value={day} change={n=>update(2,n)}/>
    </div>
    <div className="picker-bar picker-footer">
      <button type="button" onClick={()=>choose(year+"-"+pad(month)+"-"+pad(day))}>完成</button>
    </div>
  </>;
}

function formatBirthday(raw:string) {
  const digits=raw.replace(/[^0-9]/g,"").slice(0,8);
  return [digits.slice(0,4),digits.slice(4,6),digits.slice(6)].filter(Boolean).join("/");
}

const roles:Record<string,string>={"":"稍後填寫",...elderRelationshipOptions};
export function SpacePicker({field,value,change,issue}:{issue?:string;field:"birth_date"|"creator_relationship";value:string;change:(v:Partial<CreationDraft>)=>void}){
  const birthday=field==="birth_date";
  const label=birthday?"生日":"與照護對象的關係";
  const id=useId();
  const invalid=birthday && !!value && !!validateBasicProfile({name:"_",birth_date:value,care_notes:""});
  const [touched,setTouched]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const cursor=useRef<number|null>(null);
  useLayoutEffect(()=>{
    if(cursor.current!==null && input.current===document.activeElement)
      input.current?.setSelectionRange(cursor.current,cursor.current);
    cursor.current=null;
  },[value]);
  const [mode,setMode]=useState<"sheet"|"inline"|null>(null);
  const [closing,setClosing]=useState(false);
  const panel=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const root=useRef<HTMLDivElement>(null);
  function dismiss(){setClosing(true);}
  function select(v:string){change({[field]:v});dismiss();}
  useLayoutEffect(()=>{
    if(!mode)return;
    const sheet=panel.current;
    if(sheet)sheet.showModal();
    const current=root.current?.querySelector<HTMLElement>('[aria-pressed="true"],[role="spinbutton"]');
    current?.focus({preventScroll:true});
    if(!birthday)current?.scrollIntoView({block:"nearest"});
    // A closed dialog has no layout when the wheels first mount.
    root.current?.querySelectorAll<HTMLElement>(".date-wheel").forEach(w=>{
      w.scrollTop=Number(w.dataset.position)*row;
    });
    return ()=>{sheet?.close();};
  },[mode,birthday]);
  useEffect(()=>{
    if(!closing)return;
    const timer=setTimeout(()=>{
      panel.current?.close(); setMode(null);setClosing(false);
      if(document.activeElement===document.body || root.current?.contains(document.activeElement))trigger.current?.focus({preventScroll:true});
    },matchMedia("(prefers-reduced-motion: reduce)").matches?0:220);
    return ()=>clearTimeout(timer);
  },[closing]);
  useEffect(()=>{
    if(mode!=="inline")return;
    function outside(e:Event){if(!root.current?.contains(e.target as Node))setMode(null);}
    document.addEventListener("pointerdown",outside);
    document.addEventListener("focusin",outside);
    return ()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("focusin",outside);};
  },[mode]);
  const contents=mode && <>
    <div className="picker-bar"><strong>{label}</strong><button type="button" onClick={dismiss}>取消</button></div>
    {birthday?<Birthday value={invalid?"":value} choose={select}/>:<div className="role-choices">
      {Object.entries(roles).map(([key,text])=><button type="button" key={key} aria-pressed={key===value}
        onClick={()=>select(key)}>{text}{key===value && <Check size={18} aria-hidden/>}</button>)}
    </div>}
  </>;
  return <div className="care-field space-picker" ref={root} onKeyDown={e=>{
    if(mode && e.key==="Escape"){e.preventDefault();e.stopPropagation();dismiss();}
  }}>
    <span id={id+"-label"}>{label} <small>（選填）</small></span>
    <input type="hidden" name={field} value={value}/>
    <div className={birthday?"birthday-line":"relationship-line"}>
      {birthday && <input type="text" inputMode="numeric" ref={input} placeholder="YYYY/MM/DD"
        autoComplete="off" aria-labelledby={id+"-label"} aria-invalid={(touched || !!issue) && invalid}
        aria-describedby={(touched || !!issue) && invalid?id+"-error":undefined}
        value={value.replaceAll("-","/")}
        onFocus={()=>{setTouched(false);if(mode==="inline")setMode(null);}}
        onBlur={()=>setTouched(true)}
        onKeyDown={e=>{
          const el=e.currentTarget, pos=el.selectionStart??0;
          if(pos!==el.selectionEnd)return;
          if(e.key==="Backspace" && el.value[pos-1]==="/")el.setSelectionRange(pos-2,pos);
          if(e.key==="Delete" && el.value[pos]==="/")el.setSelectionRange(pos,pos+2);
        }}
        onChange={e=>{
          const el=e.currentTarget;
          const raw=el.value.normalize("NFKC");
          const parts=raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
          const formatted=parts && (e.nativeEvent as InputEvent).inputType==="insertFromPaste"
            ? parts[1]+"/"+pad(+parts[2])+"/"+pad(+parts[3]) : formatBirthday(raw);
          const pos=el.selectionStart??raw.length;
          cursor.current=pos===raw.length?formatted.length:formatBirthday(raw.slice(0,pos)).length;
          change({birth_date:formatted.replaceAll("/","-")});
        }}/>}
      <button type="button" className={birthday?"birthday-open":"picker-trigger"} ref={trigger} aria-expanded={!!mode}
        aria-label={birthday?"開啟生日滾輪":undefined} aria-labelledby={birthday?undefined:id+"-label "+id+"-value"} aria-controls={mode?id:undefined}
        onClick={()=>mode?dismiss():setMode(matchMedia("(max-width:700px)").matches?"sheet":"inline")}>
        {birthday?<CalendarDays size={18} strokeWidth={1.6}/>:<><span id={id+"-value"}>{roles[value]}</span><ChevronDown size={19} strokeWidth={1.6}/></>}
      </button>
    </div>
    {(touched || !!issue) && invalid && <small id={id+"-error"} role="alert">請輸入有效生日（YYYY/MM/DD），日期不能晚於今天。</small>}
    {mode==="sheet"?<dialog ref={panel} className="picker-panel" id={id} aria-label={label}
      data-closing={closing} onCancel={e=>{e.preventDefault();dismiss();}}
      onClick={e=>{if(e.target===e.currentTarget && e.clientY<e.currentTarget.getBoundingClientRect().top)dismiss();}}>
      {contents}
    </dialog>:mode==="inline" && <section id={id} className="picker-panel" aria-label={label} data-closing={closing}>{contents}</section>}
  </div>;
}
