import { AppIcon, type AppIconName } from "./AppDesign";
export const desktopNavigation:{id:string;label:string;icon:AppIconName;admin?:boolean;section?:boolean}[]=[
  {id:"home",label:"今日",icon:"home"},{id:"records",label:"紀錄",icon:"records"},
  {id:"add",label:"新增紀錄",icon:"plus"},{id:"reminders",label:"安排",icon:"agenda"},
  {id:"settings",label:"我的",icon:"profile",section:true},
];
const accountNavigation:{id:string;label:string;icon:AppIconName;section?:boolean}[]=[
  {id:"spaces",label:"我的照護空間",icon:"workspace"},{id:"settings",label:"帳號設定",icon:"settings"},{id:"help",label:"說明",icon:"alert"},
];
export function AccountNavigation({current,busy,onNavigate}:{current:string;busy:boolean;onNavigate:(id:string)=>void}){
  return <nav className="anx-bottom-navigation anx-account-navigation" aria-label="帳號導覽">{accountNavigation.map(item=><button type="button" key={item.id} aria-current={current===item.id?"page":undefined} disabled={busy} onClick={()=>onNavigate(item.id)}><AppIcon name={item.icon}/>{item.label}</button>)}</nav>;
}
export function DesktopNavigation({current,hasSpace,canAdd,canManage,busy,onNavigate}:{current:string;hasSpace:boolean;canAdd:boolean;canManage:boolean;busy:boolean;onNavigate:(id:string)=>void}) {
  const navigation=hasSpace?desktopNavigation.filter(item=>!item.admin||canManage):accountNavigation;
  return <nav className="anx-desktop-navigation" aria-label={hasSpace?"桌面主要導覽":"帳號導覽"}>{navigation.map(item=><div className={item.section?"anx-nav-section":undefined} key={item.id}><button type="button" data-guide-nav={item.id} aria-current={current===item.id?"page":undefined} disabled={busy||(item.id==="add"&&!canAdd)} onClick={()=>onNavigate(item.id)}><AppIcon name={item.icon}/><span>{item.label}</span></button></div>)}</nav>;
}
