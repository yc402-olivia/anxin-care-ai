import type { ReactNode } from "react";
import { AppIcon, BrandMark } from "./AppDesign";
import { ThemeToggle } from "./Appearance";

/** Shared presentation only; real authentication stays in CareCompanion/Supabase. */
export function CareLoginScreen({ children, title = "登入安心陪診", eyebrow = "讓每一次照護，都有安心的陪伴", intro = "登入後，選擇照護對象的空間，查看今天的安排與紀錄。", brand = "安心陪診", points = ["不需密碼", "依帳號存取資料", "隨時可以登出"], safety = "安心陪診只協助整理與提醒，不提供診斷或更改醫囑。", preview = false }: {
  children: ReactNode; title?: string; eyebrow?: string; intro?: string; brand?: string; points?: string[]; safety?: string; preview?: boolean;
}) {
  return <main className={`auth-shell${preview ? " auth-preview" : ""}`}>
    <aside className="auth-identity">
      <div className="auth-brand"><BrandMark/><strong>AnxinCare</strong></div>
      <div className="auth-identity-copy"><p className="anx-kicker">FAMILY CARE WORKSPACE</p><p className="auth-identity-title">家庭照護<br/>協作工作台</p><p>整理日常安排、健康紀錄與照護交班。</p></div>
      <p className="auth-identity-footer"><AppIcon name="shield"/> {safety}</p>
    </aside>
    <div className="auth-stage"><div className="auth-theme"><ThemeToggle/></div><section className="auth-card" aria-labelledby="login-title">
      <div className="auth-brand auth-mobile-brand"><BrandMark/><strong>{brand}</strong></div>
      <p className="auth-eyebrow">{eyebrow}</p>
      <h1 id="login-title">{title}</h1>
      <p className="auth-intro">{intro}</p>
      {children}
      <div className="auth-points">{points.map(point => <span key={point}><AppIcon name="check"/> {point}</span>)}</div>
      <p className="auth-safety">{safety}</p>
    </section></div>
  </main>;
}
