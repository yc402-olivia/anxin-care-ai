"use client";
import { useEffect, useState } from "react";
type InstallEvent=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:"accepted"|"dismissed"}>};
/** Install UI only: no patient data, credentials or background sync. */
export function InstallGuide() {
  const [prompt,setPrompt]=useState<InstallEvent|null>(null),[installed,setInstalled]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
  useEffect(()=>{
    const media=window.matchMedia("(display-mode: standalone)");
    const check=()=>setInstalled(media.matches||Boolean((navigator as Navigator&{standalone?:boolean}).standalone));
    const available=(e:Event)=>{e.preventDefault();setPrompt(e as InstallEvent);};
    const done=()=>{setInstalled(true);setPrompt(null);};check();
    window.addEventListener("beforeinstallprompt",available);window.addEventListener("appinstalled",done);media.addEventListener("change",check);
    return()=>{window.removeEventListener("beforeinstallprompt",available);window.removeEventListener("appinstalled",done);media.removeEventListener("change",check);};
  },[]);
  return <details className="anx-install-guide anx-panel"><summary>安裝 AnxinCare App</summary>{installed?<p role="status">目前以 App 獨立視窗開啟。</p>:<><p>安裝不需要 Apple 帳號。公開網址需使用 HTTPS；目前本機網址只能在這台電腦開啟。</p>{prompt&&<button type="button" className="care-button" disabled={busy} onClick={async()=>{if(busy)return;setBusy(true);try{await prompt.prompt();const result=await prompt.userChoice;setNotice(result.outcome==="accepted"?"已接受安裝，請依瀏覽器提示完成。":"已取消安裝，仍可使用網頁。");}catch{setNotice("此瀏覽器未提供安裝提示，請參考下方方式。");}finally{setBusy(false);setPrompt(null);}}}>安裝 App</button>}<ul><li>iPhone／iPad：用 Safari 開啟，從分享選單選「加入主畫面」，並以網頁 App 開啟。</li><li>Android：用 Chrome 的選單選「安裝應用程式」或「加到主畫面」。</li><li>Mac／Windows：支援的 Chrome／Edge 可從網址列或選單安裝；未出現選項時仍可使用瀏覽器。</li></ul><p>本 App 不離線保存照護資料。更新時請先儲存操作，再按更新提示重新載入。</p></>}{notice&&<p role="status">{notice}</p>}</details>;
}
