import { AppIcon, type AppIconName } from "./AppDesign";
export const desktopNavigation:{id:string;label:string;icon:AppIconName;admin?:boolean;section?:boolean}[]=[
  {id:"home",label:"總覽",icon:"home"},{id:"reminders",label:"照護計畫",icon:"records"},{id:"medication",label:"用藥管理",icon:"pill"},
  {id:"health",label:"健康紀錄",icon:"chart"},{id:"calendar",label:"行事曆",icon:"calendar"},
  {id:"members",label:"家庭成員",icon:"users",admin:true},{id:"records",label:"照護紀錄",icon:"activity"},
  {id:"voice",label:"AI 助理",icon:"sparkles",section:true},{id:"settings",label:"設定",icon:"settings",section:true},{id:"help",label:"說明",icon:"alert"},
];
const accountNavigation:{id:string;label:string;icon:AppIconName;section?:boolean}[]=[
  {id:"spaces",label:"我的照護空間",icon:"workspace"},{id:"settings",label:"帳號設定",icon:"settings"},{id:"help",label:"說明",icon:"alert"},
];
export function AccountNavigation({current,busy,onNavigate}:{current:string;busy:boolean;onNavigate:(id:string)=>void}){
  return <nav className="anx-bottom-navigation anx-account-navigation" aria-label="帳號導覽">{accountNavigation.map(item=><button type="button" key={item.id} aria-current={current===item.id?"page":undefined} disabled={busy} onClick={()=>onNavigate(item.id)}><AppIcon name={item.icon}/>{item.label}</button>)}</nav>;
}
export function DesktopNavigation({current,hasSpace,canManage,busy,onNavigate}:{current:string;hasSpace:boolean;canManage:boolean;busy:boolean;onNavigate:(id:string)=>void}) {
  const navigation=hasSpace?desktopNavigation.filter(item=>!item.admin||canManage):accountNavigation;
  return <nav className="anx-desktop-navigation" aria-label={hasSpace?"桌面主要導覽":"帳號導覽"}>{navigation.map(item=><div className={item.section?"anx-nav-section":undefined} key={item.id}><button type="button" aria-current={current===item.id?"page":undefined} disabled={busy} onClick={()=>onNavigate(item.id)}><AppIcon name={item.icon}/><span>{item.label}</span></button></div>)}</nav>;
}
