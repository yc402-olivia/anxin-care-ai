import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { AppIcon, BrandMark } from "./AppDesign";
import { ThemeToggle } from "./Appearance";

const headings = {
  email: "輸入電子郵件以繼續", login: "輸入密碼", signup: "建立帳號",
  forgot: "重設密碼", reset: "設定新密碼", verify: "請確認電子郵件",
  sent: "請查看重設密碼信件", apple: "使用 Apple 登入", google: "使用 Google 登入"
};
type Step = keyof typeof headings;
type Props = {
  loginLink?: {send:(email:string)=>Promise<void>; disabled:boolean; wait:number; message:string; isError:boolean};
  safety?: string; passkey?: boolean; apple?: boolean; google?: boolean;
} & ({ preview: true; enter: () => void; client?: never; recovery?: never; done?: never; unavailable?: never }
  | { preview?: false; client: SupabaseClient | null; recovery: boolean; done: () => void; unavailable: string });

export function CareLoginScreen(props: Props) {
  const { preview, client, safety = "安心陪診只協助整理與提醒，不提供診斷或更改醫囑。" } = props;
  const [step, setStep] = useState<Step>(props.recovery ? "reset" : "email");
  const [email, setEmail] = useState("");
  const [showLink,setShowLink]=useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const passwordStep = step === "login" || step === "signup" || step === "reset";
  const sent = step === "verify" || step === "sent";
  const social = step === "google" || step === "apple";
  function go(next: Step) { setShowLink(false); setMessage(""); setStep(next); }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setShowLink(false);
    setBusy(true);
    setMessage("");
    try { await action(); }
    catch { setMessage("無法完成操作，請稍後再試。"); }
    finally { setBusy(false); }
  }
  function provider(name: "apple" | "google") {
    if (preview) return go(name);
    if (client) void run(async () => {
      const { error } = await client.auth.signInWithOAuth({ provider:name, options:{redirectTo:location.origin + "/"} });
      if (error) setMessage("無法開啟登入服務，請改用 Email。");
    });
  }
  async function submit(password: string) {
    if (step === "email") return go("login");
    if (preview) {
      if (step === "signup") return go("verify");
      if (step === "forgot") return go("sent");
      if (step === "login" && password !== "demo1234") return setMessage("請輸入示範密碼 demo1234");
      return props.enter();
    }
    if (!client) return;
    const redirectTo = location.origin + "/";
    const result = step === "signup"
      ? await client.auth.signUp({email,password,options:{emailRedirectTo:redirectTo}})
      : step === "forgot" ? await client.auth.resetPasswordForEmail(email,{redirectTo})
      : step === "reset" ? await client.auth.updateUser({password})
      : await client.auth.signInWithPassword({email,password});
    if (result.error) {
      if (result.error.status === 429) return setMessage("操作頻繁，請稍後再試。");
      if (result.error.code === "email_not_confirmed") return go("verify");
      return setMessage(step === "login" ? "請確認信箱與密碼是否正確。" : step === "forgot" ? "寄送失敗，請稍後再試。" : "設定失敗，請確認信箱或換一組密碼。");
    }
    if (step === "reset") props.done();
    if (step === "signup" && !("session" in result.data && result.data.session)) go("verify");
    if (step === "forgot") go("sent");
  }
  const action = step === "login" ? "登入" : step === "forgot" ? "寄送重設密碼信件" : step === "email" ? "繼續" : headings[step];
  const hint = preview ? step === "login" ? "示範密碼 demo1234，請勿輸入真實密碼" : step === "signup" || step === "reset" ? "僅模擬流程，不會儲存或變更密碼" : "僅供預覽，不會寄信或連接真實帳號"
    : step === "email" ? "首次使用可在下一步建立帳號" : step === "signup" || step === "reset" ? "請使用至少 8 個字元" : "";
  return <main className={`auth-shell mist-login${preview ? " auth-preview" : ""}`}>
    <div className="mist-nav"><ThemeToggle/></div>
    <section className="auth-card" aria-labelledby="login-title">
      <EntryBrand/>
      <div className="entry-content">
        <h1 id="login-title" aria-live="polite">{headings[step]}</h1>
        {!preview && !client ? <p role="alert">{props.unavailable}</p> : <>
          {sent || social ? <div className="login-links">
            {sent && <p>{email}</p>}
            {preview && <button onClick={() => step === "sent" ? go("reset") : props.enter()}>{social ? "模擬授權登入" : step === "sent" ? "模擬開啟重設連結" : "模擬完成驗證"}</button>}
          </div> :
          <form key={step} className="login-form" autoComplete={preview ? "off" : "on"} onSubmit={event=>{
            event.preventDefault();
            const password = String(new FormData(event.currentTarget).get("password") || "");
            void run(()=>submit(password));
          }}>
            {step !== "reset" && <input aria-label="Email" type="email" name="email" inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete={preview ? "off" : "username"} placeholder={preview ? "demo@example.com" : "name@example.com"} value={email} onChange={e=>setEmail(e.target.value)} readOnly={passwordStep} required enterKeyHint="next"/>}
            {passwordStep && <>
              <LockKeyhole className="login-lock" size={19} strokeWidth={1.6} aria-hidden/>
              <input key={step} autoFocus aria-label={headings[step]} name="password" type="password" autoComplete={preview ? "off" : step==="login" ? "current-password" : "new-password"} placeholder={step==="login" ? "密碼" : "新密碼（至少 8 個字元）"} minLength={step==="login" ? 1 : 8} required enterKeyHint="go"/>
            </>}
            <button type="submit" aria-label={action} title={action} disabled={busy}><ContinueIcon/></button>
          </form>}
          <div className="login-links">
            {step === "email" && <>
              {(preview || props.apple || props.google) && <div className="login-providers">
                {(preview || props.apple) && <button type="button" disabled={busy} onClick={()=>provider("apple")}>
                  <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M17.05 12.54c-.03-3 2.46-4.46 2.57-4.53-1.41-2.06-3.6-2.34-4.37-2.36-1.84-.19-3.62 1.1-4.56 1.1-.96 0-2.4-1.08-3.96-1.05-2 .03-3.88 1.19-4.91 3-2.12 3.67-.54 9.07 1.49 12.04 1.02 1.46 2.2 3.08 3.76 3.02 1.52-.06 2.09-.96 3.92-.96 1.82 0 2.35.96 3.93.92 1.63-.02 2.66-1.46 3.64-2.93 1.17-1.66 1.64-3.3 1.66-3.38-.04-.01-3.14-1.2-3.17-4.87ZM14.05 3.7C14.87 2.68 15.43 1.3 15.27 0c-1.18.05-2.66.82-3.51 1.81-.75.87-1.42 2.3-1.24 3.56 1.33.1 2.68-.66 3.53-1.67Z" transform="translate(1.32 0)"/>
                  </svg>
                  <span>使用 Apple 登入</span>
                </button>}
                {(preview || props.google) && <button type="button" disabled={busy} onClick={()=>provider("google")}>
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.14-3.09-.4-4.55H24v9.02h12.94c-.58 2.96-2.27 5.46-4.8 7.15v6h7.73c4.52-4.16 7.11-10.29 7.11-17.62Z"/>
                    <path fill="#34A853" d="M24 48c6.48 0 11.92-2.15 15.87-5.83l-7.73-6c-2.15 1.44-4.9 2.29-8.14 2.29-6.25 0-11.55-4.22-13.45-9.9H2.56v6.2A24 24 0 0 0 24 48Z"/>
                    <path fill="#FBBC05" d="M10.55 28.56a14.43 14.43 0 0 1 0-9.12v-6.2H2.56a24 24 0 0 0 0 21.52Z"/>
                    <path fill="#EA4335" d="M24 9.54c3.53 0 6.7 1.21 9.2 3.59l6.87-6.87C35.91 2.38 30.48 0 24 0A24 24 0 0 0 2.56 13.24l7.99 6.2C12.45 13.76 17.75 9.54 24 9.54Z"/>
                  </svg>
                  <span>使用 Google 登入</span>
                </button>}
              </div>}
              {props.passkey && client && <button disabled={busy} onClick={()=>run(async()=>{
                const {error}=await client.auth.signInWithPasskey();
                if(error) setMessage("未完成通行密鑰登入，請重試或使用 Email。");
              })}>使用通行密鑰</button>}
              {preview && <button className="login-demo" disabled={busy} onClick={props.enter}>體驗示範帳號</button>}
            </>}
            {step==="login" && <>
              {props.loginLink && <button disabled={busy || props.loginLink.disabled} onClick={()=>{
                setMessage("");setShowLink(true);void props.loginLink?.send(email);
              }}>寄送登入連結{props.loginLink.wait>0 ? `（${props.loginLink.wait}s）` : ""}</button>}
              <button disabled={busy} onClick={()=>go("signup")}>建立帳號</button>
              <button disabled={busy} onClick={()=>go("forgot")}>忘記密碼？</button>
            </>}
            {step!=="email" && <button disabled={busy} onClick={()=>{
              if(step==="reset" && client) void run(async()=>{const {error}=await client.auth.signOut({scope:"local"}); if(error) throw error;});
              else go(step==="signup" || step==="forgot" ? "login" : "email");
            }}>{step==="reset" ? "取消並返回登入" : "返回"}</button>}
          </div>
          {showLink && props.loginLink && <p className={props.loginLink.isError?"auth-error":"mist-note"} role="status">{props.loginLink.message}</p>}
          {(message || hint || busy) && <p className="mist-note" role="status"><AppIcon name="shield"/>{busy ? "處理中…" : message || hint}</p>}
        </>}
      </div>
    </section>
    <p className="mist-disclaimer">{safety}</p>
  </main>;
}

export function EntryBrand() {
  return <div className="entry-brand"><BrandMark/><strong>AnxinCare</strong></div>;
}
function ContinueIcon() {
  return <span className="continue-symbol"><ArrowRight size={21} strokeWidth={1.5} aria-hidden="true"/></span>;
}
