import type { ReactNode } from "react";
import { Activity, Bell, CalendarDays, Camera, ChartNoAxesCombined, Check, ChevronLeft, ChevronRight, CircleAlert, ClipboardList, Ellipsis, Footprints, Heart, House, LayoutGrid, LogIn, Mic, Pill, Plus, Settings, ShieldCheck, Smile, Sparkles, UserRound, UsersRound, Utensils } from "lucide-react";
import type { ElderlyProfile } from "./profiles";
import { spaceRoleLabels, type DemoSpace, type SpaceRole } from "./designModel";
import { MeasurementSummary } from "./MeasurementSummary";
import type { Metric } from "./part2Model";
import type { Measurement } from "./part2Model";

export type AppIconName = "heart" | "home" | "records" | "microphone" | "bell" | "more" | "back" | "arrow" | "plus" | "join" | "users" | "profile" | "shield" | "calendar" | "check" | "activity" | "alert" | "settings" | "utensils" | "pill" | "walk" | "smile" | "chart" | "camera" | "sparkles" | "workspace";
const icons = {
  utensils:Utensils,pill:Pill,walk:Footprints,smile:Smile,chart:ChartNoAxesCombined,heart:Heart,home:House,
  records:ClipboardList,microphone:Mic,bell:Bell,more:Ellipsis,back:ChevronLeft,arrow:ChevronRight,plus:Plus,
  join:LogIn,users:UsersRound,profile:UserRound,shield:ShieldCheck,calendar:CalendarDays,check:Check,
  activity:Activity,alert:CircleAlert,settings:Settings,camera:Camera,sparkles:Sparkles,
  workspace:LayoutGrid,
} as const;
export function AppIcon({ name, className = "" }: { name: AppIconName; className?: string }) {
  const Icon=icons[name];
  return <Icon className={`anx-icon ${className}`} size={20} strokeWidth={1.75} aria-hidden="true"/>;
}
export function BrandMark(){return <span className="anx-logo-symbol"><svg viewBox="0 0 44 44" role="presentation" aria-hidden="true"><path d="M22 38C12 31 3 24 3 15.5 3 9.4 7.6 6 12.5 6c3.3 0 5.7 1.5 7.6 4.2" fill="none" stroke="#10b9e9" strokeWidth="3.5" strokeLinecap="round"/><path d="M22 15c2.5-6 6.1-10 11-10 5 0 8 3.5 8 8.6C41 23 31 31.5 22 38" fill="none" stroke="#a17af8" strokeWidth="3.5" strokeLinecap="round"/></svg></span>;}
export function AppLogo() {
  return <span className="anx-logo"><BrandMark/><span className="anx-logo-text"><strong>AnxinCare</strong><small>智慧照護平台</small></span></span>;
}
export function RoleBadge({ role }: { role: SpaceRole | null }) {
  return role ? <span className={`anx-role anx-role-${role}`}>{spaceRoleLabels[role]}</span> : null;
}
export function DemoLabel() {
  return <p className="anx-demo-label"><span aria-hidden="true">DEMO</span>Demo Data · 展示資料，非真實健康紀錄</p>;
}
export function ElderOverview({profile,demo,role,profiles,onSwitch,todayTasks}:{
  profile:ElderlyProfile;demo?:DemoSpace;role:SpaceRole|null;
  profiles:ElderlyProfile[];onSwitch:(id:string)=>void;todayTasks:ReactNode;
}){
  const now=new Date();
  const date=new Intl.DateTimeFormat("zh-TW",{month:"long",day:"numeric",timeZone:"Asia/Taipei"}).format(now);
  const weekday=new Intl.DateTimeFormat("zh-TW",{weekday:"short",timeZone:"Asia/Taipei"}).format(now);
  return <div className="anx-overview">
    <header className="anx-dashboard-heading">
      <div className="anx-dashboard-date"><strong>{date}</strong><span>（{weekday}）</span></div>
      <label className="anx-dashboard-space"><span>照護對象</span><select aria-label="照護對象" value={profile.id} onChange={event=>onSwitch(event.target.value)}>{profiles.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      {demo&&<DemoLabel/>}
      <span className="anx-sr-only">{role ? `目前空間角色：${spaceRoleLabels[role]}` : "尚無角色資料"}</span>
    </header>
    {todayTasks}
  </div>;
}
export function MetricCard({label,metric,row,unit,href}:{label:string;metric:Metric;row:Measurement|null;unit:string;href:string}){
  return <a className={`anx-metric metric-${metric}`} aria-label={`查看${label}健康數據`} href={href}>
    <AppIcon name={metric==="blood_pressure"?"heart":metric==="pulse"?"activity":metric==="weight"?"chart":"activity"}/>
    <div><h3>{label}</h3><MeasurementSummary row={row} unit={unit} compact/></div>
  </a>;
}
export type AppNavId = "home" | "records" | "assistant" | "reminders" | "settings";
export const appNavigation: { id: AppNavId; label: string; icon: AppIconName }[] = [
  { id: "home", label: "首頁", icon: "home" }, { id: "records", label: "紀錄", icon: "records" },
  { id: "assistant", label: "AI 助理", icon: "microphone" }, { id: "reminders", label: "照護計畫", icon: "calendar" }, { id: "settings", label: "更多", icon: "more" },
];
export function AppNavigation({ current, disabled, onNavigate, desktop = false, moreOpen = false }: { current: string; disabled: boolean; onNavigate: (id: AppNavId) => void; desktop?: boolean; moreOpen?: boolean }) {
  return <nav className={desktop ? "anx-desktop-navigation" : "anx-bottom-navigation"} aria-label={desktop ? "桌面主要導覽" : "主要導覽"}>{appNavigation.map(item => <button type="button" key={item.id} className={item.id === "assistant" ? "anx-nav-ai" : ""} disabled={disabled} aria-current={(current === item.id || (current === "spaces" && item.id === "home")) ? "page" : undefined} aria-haspopup={item.id==="settings"&&!desktop?"dialog":undefined} aria-expanded={item.id==="settings"&&!desktop?moreOpen:undefined} onClick={() => onNavigate(item.id)}><span><AppIcon name={item.icon} /></span>{item.label}</button>)}</nav>;
}
