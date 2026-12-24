"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Moon, Sun } from "lucide-react";

type Appearance = "light" | "dark";
const storageKey="anxincare-appearance-v1";
const AppearanceContext=createContext<{mode:Appearance;choose:(mode:Appearance)=>void}>({mode:"light",choose:()=>{}});
function applyAppearance(mode:Appearance){
  document.documentElement.dataset.theme=mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content",mode==="dark"?"#101c24":"#f1f5f6");
}
export function AppearanceProvider({children}:{children:ReactNode}){
  const [mode,setMode]=useState<Appearance>("light");
  useEffect(()=>{
    const restore=(stored:string|null)=>{
      const value=stored==="dark"?"dark":"light";
      applyAppearance(value);setMode(value);
    };
    try{restore(window.localStorage.getItem(storageKey));}catch{restore(null);}
    const sync=(event:StorageEvent)=>{if(event.key===storageKey)restore(event.newValue);};
    window.addEventListener("storage",sync);
    return()=>window.removeEventListener("storage",sync);
  },[]);
  function choose(value:Appearance){
    applyAppearance(value);setMode(value);
    try{window.localStorage.setItem(storageKey,value);}catch{/* Appearance is still applied until the page is reloaded. */}
  }
  return <AppearanceContext.Provider value={{mode,choose}}>{children}</AppearanceContext.Provider>;
}
export function ThemeToggle(){
  const {mode,choose}=useContext(AppearanceContext);
  const next=mode==="dark"?"light":"dark";
  const label=next==="dark"?"切換至深色模式":"切換至淺色模式";
  const Icon=next==="dark"?Moon:Sun;
  return <button type="button" className="anx-icon-button anx-theme-toggle" aria-label={label} title={label}
    onMouseDown={event=>{if(event.button===0){event.preventDefault();event.currentTarget.focus({preventScroll:true});}}}
    onClick={()=>choose(next)}><Icon size={21} aria-hidden="true"/></button>;
}
export function AppearanceSettings(){
  const {mode,choose}=useContext(AppearanceContext);
  return <section className="anx-panel anx-appearance" aria-labelledby="anx-appearance-title">
    <div><h2 id="anx-appearance-title">外觀</h2><p>選擇此瀏覽器使用的介面配色，重新開啟時會保留。</p></div>
    <div className="anx-appearance-options" role="group" aria-label="介面配色">
      <button type="button" aria-pressed={mode==="light"} onClick={()=>choose("light")}><Sun size={18} aria-hidden="true"/>淺色模式</button>
      <button type="button" aria-pressed={mode==="dark"} onClick={()=>choose("dark")}><Moon size={18} aria-hidden="true"/>深色模式</button>
    </div>
  </section>;
}
