"use client";
import { useState } from "react";
import { AppIcon, DemoLabel } from "./AppDesign";
import { dailyCareCategories } from "./dailyCare";
import { taipeiDay, type AppRecordInput, type SpaceContext } from "./part2Model";
import type { CareAppService } from "./part2Service";
import type { VoiceDraft } from "./VoiceDraftReview";
export function VoiceRecordPage({ service, context, onRecords, onReview }: {service:CareAppService;context:SpaceContext|null;onRecords:()=>void;onReview:(drafts:VoiceDraft[])=>void}) {
  const [step,setStep]=useState<"idle"|"recording"|"review">("idle"),[transcript,setTranscript]=useState(""),[drafts,setDrafts]=useState<AppRecordInput[]>([]);
  const demo=service.mode==="demo";
  return <section className="anx-voice-page"><div className="anx-panel anx-voice-console" data-step={step}><header><span className="anx-voice-symbol"><AppIcon name="microphone" /></span><div><p className="anx-kicker">語音工作區</p><h2>語音輸入</h2></div></header>{demo?<><DemoLabel /><p>這是流程模擬，不會開啟麥克風、不錄音，也不呼叫語音辨識或 AI。下方文字與分類為固定示範。</p></>:<p role="status">日常照護的語音辨識與 AI 分類服務尚未串接，目前不會錄音或產生假辨識結果。可先使用手動紀錄；原有看診助手仍保留於「更多」。</p>}
    {(step==="idle"||step==="recording")&&<button type="button" className="anx-voice-cta" disabled={!demo||!context?.can_contribute} onClick={()=>{if(step==="idle"){setStep("recording");return;}setTranscript("今天散步 20 分鐘，午餐吃了半碗飯，心情不錯。");setDrafts([{record_date:taipeiDay(),event_time:new Date().toISOString(),category:"activity",notes:"今天散步 20 分鐘。（Demo）",source:"voice"},{record_date:taipeiDay(),event_time:new Date().toISOString(),category:"meals",notes:"午餐吃了半碗飯。（Demo）",source:"voice"},{record_date:taipeiDay(),event_time:new Date().toISOString(),category:"emotion",notes:"心情不錯。（Demo）",source:"voice"}]);setStep("review");}}><AppIcon name="microphone" />{step==="recording"?"停止錄音（Demo 模擬）":"開始錄音（Demo 模擬）"}</button>}
    {step==="recording"&&<p role="status" className="anx-demo-recording">正在模擬錄音流程，實際沒有收音。</p>}
  </div>
    {step==="review"&&<><section className="anx-panel"><h2>語音轉文字示範</h2><p className="care-note-text">{transcript}</p></section><section className="anx-panel"><h2>分類草稿（Demo）</h2><ul>{drafts.map(draft=><li key={draft.category}>{dailyCareCategories[draft.category]}：{draft.notes}</li>)}</ul><button type="button" className="anx-voice-cta" disabled={!context?.can_contribute} onClick={()=>onReview(drafts.map(input=>({id:crypto.randomUUID(),input})))}>前往照護紀錄確認草稿</button></section></>}
    {step!=="review"&&<button type="button" className="care-text-button" onClick={onRecords}>改用手動紀錄</button>}
  </section>;
}
