"use client";
import { useEffect, useState } from "react";
import { CircleHelp, Info, X } from "lucide-react";
import { AppIcon } from "./AppDesign";
import { CareDialog } from "./components";
import { guideSteps, practiceTasks, readGuide, type GuideProgress, type PracticeId } from "./guideModel";
import type { CareView } from "./careRoute";
import type { SpaceContext } from "./part2Model";

const topics = {
  pending: {
    title:"待回報是什麼意思？",
    lines:[
      ["尚未回報","還沒有人填寫結果，不代表沒有執行。今天稍晚的安排也會列在這裡。"],
      ["稍後回報","還要再確認，之後可回來更正。選這一項不會另外發送提醒。"],
      ["已回報","已填寫結果，可能是已完成，也可能是未執行。用藥回報的數字是回報筆數，不是服藥次數。"]
    ]
  },
  time: {
    title:"三種時間怎麼看？",
    lines:[
      ["排定","原本計畫的時間，例如上午 8:00 吃早餐。"],
      ["執行","事情實際發生的時間，例如 8:15 吃早餐。沒填時間會顯示「未記錄」。"],
      ["回報","系統收到回報的時間，例如 9:00 才補登。不一定是實際執行的時間。"]
    ]
  },
  access: {
    title:"聯絡人和照護成員有什麼不同？",
    lines:[
      ["聯絡人","留下姓名和電話，方便需要時聯絡。填寫資料不會開通帳號權限。"],
      ["照護成員","透過帳號邀請加入家庭。照顧者接受邀請後，還需要管理者授權，才能查看指定對象。"],
      ["管理者","可管理同一家庭的所有照護對象與成員權限。"]
    ]
  }
};

function Explanation({topic}:{topic:keyof typeof topics}){
  return <dl className="guide-explanation">{topics[topic].lines.map(([term,meaning])=>
    <div key={term}><dt>{term}</dt><dd>{meaning}</dd></div>)}</dl>;
}

export function HelpHint({topic}:{topic:keyof typeof topics}){
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" className="guide-hint" aria-label={topics[topic].title} aria-haspopup="dialog"
      onClick={()=>setOpen(true)}><Info size={18} aria-hidden="true"/></button>
    {open&&<CareDialog title={topics[topic].title} closeLabel="關閉說明" dismissible onClose={()=>setOpen(false)}>
      <Explanation topic={topic}/>
    </CareDialog>}
  </>;
}

export function HelpCenter({context,onClose,onReplay}:{
  context:SpaceContext|null;onClose:()=>void;onReplay?:()=>void;
}){
  return <CareDialog title="使用說明" className="guide-help" closeLabel="關閉說明" onClose={onClose} dismissible>
    {context&&onReplay&&<button type="button" className="guide-replay" onClick={onReplay}>
      <CircleHelp aria-hidden="true"/><span>重看新手導覽<small>回到「今日」，逐步認識主要功能</small></span><AppIcon name="arrow"/>
    </button>}
    <div className="guide-questions">
      {context?<details open><summary>要記一件事，該去哪裡？</summary>
        {context.can_contribute?<p>已經發生的事，點「新增」。還沒發生的事，到「安排」排時間。已經排好的事，請直接在原本的安排下回報，不必重複新增。</p>:<p>你在這個空間只有查看權限，可在「紀錄」查看已發生的事，在「安排」查看行程。需要新增或回報時，請聯絡管理者。</p>}
      </details>:<details open><summary>第一次使用，怎麼開始？</summary>
        <p>家人已邀請你，請選「加入其他空間」。如果由你開始照護，選「建立新空間」。選好照護對象，再點「進入照護空間」。</p>
      </details>}
      {context&&<details><summary>怎麼查之前的紀錄？</summary><p>點「紀錄」，選日期和分類，再點開想看的項目。例如選昨天和「活動」，就能找昨天的散步紀錄。健康量測僅顯示最近七天。</p></details>}
      {(Object.keys(topics) as (keyof typeof topics)[]).map(topic=>
        <details key={topic}><summary>{topics[topic].title}</summary><Explanation topic={topic}/></details>)}
      <details><summary>怎麼切換照護對象？</summary><p>進入空間後，點畫面上方的名字，就能重新選擇。每個空間的權限可能不同，新增前請先確認姓名。</p></details>
      <details><summary>如何切換深色模式？</summary><p>點右上角的月亮或太陽圖示，就能切換深色與淺色模式。</p></details>
    </div>
  </CareDialog>;
}

export function CareGuide({context,view,adding,help,busy,onCloseHelp,onOpen,mode}:{
  context:SpaceContext;view:CareView;adding:boolean;help:boolean;busy:boolean;mode:string;
  onCloseHelp:()=>void;onOpen:(id:PracticeId|"home")=>void;
}){
  // Only store tutorial preferences, never recipient IDs, care events or form contents.
  const key = "anxincare-guide-v1:"+mode+":"+context.user_id;
  const [progress,setProgress]=useState<GuideProgress>(()=>{
    try { return readGuide(window.localStorage.getItem(key)); }
    catch { return readGuide(null); }
  });
  const [index,setIndex]=useState(0);
  const steps=guideSteps(context);
  const tasks=practiceTasks(context);
  const current=Math.min(index,steps.length-1);
  const step=steps[current];
  const last=current===steps.length-1;
  const done=tasks.filter(t=>progress.visited.includes(t.id)).length;
  const opened=tasks.find(t=>t.id===(adding?"add":view==="calendar"?"reminders":view));
  if(opened && progress.stage!=="hidden" && !progress.visited.includes(opened.id)){
    setProgress({...progress,visited:[...progress.visited,opened.id]});
  }
  useEffect(()=>{
    try { window.localStorage.setItem(key,JSON.stringify(progress)); }
    catch { /* The tour remains usable when browser storage is blocked. */ }
  },[key,progress]);
  function finish(stage:"hidden"|"practice"){
    setProgress({...progress,stage});
    requestAnimationFrame(()=>document.querySelector<HTMLElement>(".guide-checks summary, .family-lead h2")?.focus({preventScroll:true}));
  }
  return <>
    {help&&<HelpCenter context={context} onClose={onCloseHelp} onReplay={()=>{
      onOpen("home");
      setIndex(0);
      setProgress({...progress,stage:"tour"});
      requestAnimationFrame(()=>document.querySelector<HTMLElement>(".care-guide h2")?.focus({preventScroll:true}));
    }}/>}
    {view==="home" && progress.stage==="tour" && <section className="care-guide" data-step={step.id} aria-label="新手導覽">
      <div className="guide-copy" aria-live="polite" aria-atomic="true">
        <div className="guide-meta">
          <span>新手導覽 · {current+1} / {steps.length}</span>
          <span className="guide-meter" aria-hidden="true">{steps.map((s,i)=><i key={s.id} data-lit={i<=current}/>)}</span>
        </div>
        <h2 tabIndex={-1}><AppIcon name={step.icon}/>{step.label}<span >｜</span>{step.title}</h2>
        <p>{step.text}</p>
      </div>
      <div className="guide-buttons">
        <button type="button" className="care-text-button" onClick={()=>finish("hidden")}>略過導覽</button>
        {current>0&&<button type="button" className="care-text-button" onClick={()=>setIndex(current-1)}>上一步</button>}
        <button type="button" className="care-button" onClick={()=>last?finish("practice"):setIndex(current+1)}>
          {last?"開始使用":"下一步"}<AppIcon name={last?"check":"arrow"}/>
        </button>
      </div>
    </section>}
    {view==="home"&&progress.stage==="practice"&&done<tasks.length&&<section className="guide-checks" aria-label="上手清單">
      <details>
        <summary>試試常用功能 <span>{done} / {tasks.length}</span></summary>
        {tasks.map(task=>{
          const seen=progress.visited.includes(task.id);
          return <button type="button" key={task.id} disabled={busy} onClick={()=>onOpen(task.id)}>
            <span data-seen={seen}>{seen&&<AppIcon name="check"/>}</span>
            <span className="anx-sr-only">{seen?"已看過：":"尚未看過："}</span>
            {task.label}<AppIcon name="arrow"/>
          </button>;
        })}
      </details>
      <button type="button" aria-label="關閉上手清單" onClick={()=>finish("hidden")}><X size={18} aria-hidden="true"/></button>
    </section>}
  </>;
}
