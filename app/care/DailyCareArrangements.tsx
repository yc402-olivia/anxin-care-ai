"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CareCard, CareDialog } from "./components";
import { careRecordToday } from "./dailyCare";
import { arrangementCategories, arrangementStatus, createArrangement, loadTodayArrangements, saveArrangementReport, validateArrangement, weekdays, type ArrangementInput, type ArrangementReport, type CareArrangement, type ReportStatus } from "./arrangements";

function ArrangementForm({ saving, error, onSave, onClose }: { saving: boolean; error: string; onSave: (input: ArrangementInput, id: string) => void; onClose: () => void }) {
  const id = useRef(crypto.randomUUID());
  const [recurrence, setRecurrence] = useState<ArrangementInput["recurrence_type"]>("daily");
  const [category, setCategory] = useState<ArrangementInput["category"]>("general");
  const [validation, setValidation] = useState("");
  return <form className="care-profile-form" noValidate onSubmit={event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const once = recurrence === "once";
    const from = String(fields.get("effective_from") || "");
    const input: ArrangementInput = { title: String(fields.get("title") || ""), description: String(fields.get("description") || ""), category,
      scheduled_time: String(fields.get("scheduled_time") || "") || null, recurrence_type: recurrence,
      recurrence_days: recurrence === "weekly" ? fields.getAll("recurrence_days").map(Number) : [],
      scheduled_date: once ? from : null, effective_from: from, effective_until: once ? from : String(fields.get("effective_until") || "") || null,
      requires_confirmation: fields.get("requires_confirmation") === "on" };
    const problem = validateArrangement(input) || (category === "medication" && fields.get("medical_acknowledged") !== "on" ? "請先確認用藥提醒依照醫療人員的指示填寫。" : "");
    setValidation(problem || "");
    if (!problem) onSave(input, id.current);
  }}>
    <p className="care-muted">建立一次，會在指定的日子出現。安排是提醒，不代表活動已經完成。</p>
    <fieldset disabled={saving}>
      <label className="care-field"><span>安排名稱 *</span><input name="title" required maxLength={120} placeholder="例如：早餐、下午散步、測量血壓" /></label>
      <div className="care-form-grid">
        <label className="care-field"><span>類型</span><select name="category" value={category} onChange={e => setCategory(e.target.value as typeof category)}>{Object.entries(arrangementCategories).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
        <label className="care-field"><span>時間（選填）</span><input name="scheduled_time" type="time" step={60} /><small className="care-muted">未填時間會放在「今日其他安排」。</small></label>
      </div>
      <label className="care-field"><span>重複方式</span><select value={recurrence} onChange={e => setRecurrence(e.target.value as typeof recurrence)}><option value="daily">每天</option><option value="weekly">每週指定日</option><option value="once">僅此一次</option></select></label>
      {recurrence === "weekly" && <fieldset className="care-weekday-picker"><legend>每週哪幾天？ *</legend>{weekdays.map((label, day) => <label key={day}><input type="checkbox" name="recurrence_days" value={day} /><span>週{label}</span></label>)}</fieldset>}
      <div className="care-form-grid">
        <label className="care-field"><span>{recurrence === "once" ? "安排日期 *" : "開始日期 *"}</span><input type="date" name="effective_from" required min="1800-01-01" defaultValue={careRecordToday()} /></label>
        {recurrence !== "once" && <label className="care-field"><span>結束日期（選填）</span><input type="date" name="effective_until" min="1800-01-01" /></label>}
      </div>
      <label className="care-field"><span>說明（選填）</span><textarea name="description" rows={3} maxLength={2000} placeholder="簡短寫下需要注意的事即可。" /></label>
      <label className="care-confirm-allergy"><input type="checkbox" name="requires_confirmation" /><span>需要完成回報</span></label>
      <p className="care-muted">未勾選時，只提供提醒，不會要求回報或計算未完成。</p>
      {category === "medication" && <label className="care-confirm-allergy"><input type="checkbox" name="medical_acknowledged" /><span>我已確認此提醒依照醫療人員的指示填寫；不會變更處方或醫囑。</span></label>}
    </fieldset>
    {(validation || error) && <p className="care-notice care-notice-error" role="alert">{validation || error}</p>}
    <div className="care-form-actions"><button type="button" className="care-button care-button-secondary" disabled={saving} onClick={onClose}>取消</button><button className="care-button" disabled={saving}>{saving ? "儲存中…" : "儲存安排"}</button></div>
  </form>;
}

function ReportForm({ item, previous, saving, error, onSave, onClose }: { item: CareArrangement; previous?: ArrangementReport; saving: boolean; error: string; onSave: (status: ReportStatus, notes: string) => void; onClose: () => void }) {
  return <form className="care-profile-form" onSubmit={event => {
    event.preventDefault(); const fields = new FormData(event.currentTarget);
    onSave(String(fields.get("status")) as ReportStatus, String(fields.get("notes") || ""));
  }}><p className="care-muted">只更正今天的回報，不改動明天的安排。原回報會保留在更正紀錄中。</p><fieldset disabled={saving}>
    <label className="care-field"><span>今天的回報</span><select name="status" defaultValue={previous?.status || "pending_later"}><option value="completed">{item.category === "medication" ? "已回報服用" : "已回報完成"}</option><option value="not_done">今天未執行</option><option value="pending_later">稍後回報</option></select></label>
    <label className="care-field"><span>補充說明（選填）</span><textarea name="notes" defaultValue={previous?.notes || ""} maxLength={2000} rows={3} placeholder="例如：今天下雨，沒有外出散步。" /></label>
    {item.category === "medication" && <p className="care-muted">這是用藥情況的回報，不是停藥或更改用藥的建議；請遵循醫療人員的指示。</p>}
  </fieldset>{error && <p className="care-notice care-notice-error" role="alert">{error}</p>}<div className="care-form-actions"><button type="button" className="care-button care-button-secondary" disabled={saving} onClick={onClose}>取消</button><button className="care-button" disabled={saving}>{saving ? "儲存中…" : "儲存回報"}</button></div></form>;
}

export function DailyCareArrangements({ supabase, userId, profileId, profileName }: { supabase: SupabaseClient | null; userId: string | null; profileId: string; profileName: string }) {
  const [day, setDay] = useState(careRecordToday);
  const [items, setItems] = useState<CareArrangement[]>([]);
  const [reports, setReports] = useState<ArrangementReport[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "setup" | "error">("loading");
  const [reload, setReload] = useState(0);
  const [more, setMore] = useState(false);
  const [paging, setPaging] = useState(false);
  const [editor, setEditor] = useState<"new" | CareArrangement | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const inFlight = useRef(false);
  const alive = useRef(true);
  const requestIds = useRef(new Map<string, string>());
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const tick = () => setDay(careRecordToday());
    const timer = window.setInterval(tick, 15000);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, []);
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(async () => {
      if (cancelled) return;
      setState("loading"); setError(""); requestIds.current.clear();
      if (!supabase || !userId) { setState("setup"); return; }
      const page = await loadTodayArrangements(supabase, userId, profileId, day);
      if (cancelled) return;
      setItems(page.arrangements); setReports(page.reports); setMore(page.more); setState("ready");
    }).catch(problem => { if (!cancelled) setState(["PGRST205", "42P01", "PGRST204", "42703"].includes(problem.code) ? "setup" : "error"); });
    return () => { cancelled = true; };
  }, [supabase, userId, profileId, day, reload]);

  async function create(input: ArrangementInput, id: string) {
    if (!supabase || !userId || inFlight.current) return;
    inFlight.current = true; setSaving(true); setError("");
    try {
      await createArrangement(supabase, userId, profileId, id, input);
      if (!alive.current) return;
      setEditor(null); setNotice("安排已儲存，會在指定的日子出現。"); setReload(n => n + 1);
    } catch (problem) { if (alive.current) setError(problem instanceof Error && problem.message === "ARRANGEMENT_RETRY_CONFLICT" ? "這筆安排可能已儲存。請關閉視窗並重新讀取，確認後再建立。" : "安排沒有儲存成功，填寫內容仍保留，請再試一次。"); }
    finally { inFlight.current = false; if (alive.current) setSaving(false); }
  }
  async function report(item: CareArrangement, status: ReportStatus, notes: string) {
    if (!supabase || !userId || inFlight.current || day !== careRecordToday()) return;
    inFlight.current = true; setSaving(true); setError("");
    const key = `${day}:${item.id}`;
    const id = requestIds.current.get(key) || crypto.randomUUID(); requestIds.current.set(key, id);
    try {
      const saved = await saveArrangementReport(supabase, userId, item, day, status, notes, id, reports.find(r => r.arrangement_id === item.id));
      if (!alive.current) return;
      if (day !== careRecordToday()) { setEditor(null); setReload(n => n + 1); return; }
      setReports(current => [...current.filter(r => r.arrangement_id !== item.id), saved]); setEditor(null); setNotice(`${item.title}：${arrangementStatus(item, saved)}。`);
    } catch (problem) { if (alive.current) setError(problem instanceof Error && problem.message === "REPORT_CONFLICT" ? "這筆回報剛剛已更新。請先重新讀取，確認最新內容再更正。" : "本次回報尚未確認儲存成功，請確認網路後重試或重新讀取。"); }
    finally { inFlight.current = false; if (alive.current) setSaving(false); }
  }
  async function loadMore() {
    if (!supabase || !userId || paging || inFlight.current) return;
    setPaging(true); setError("");
    try {
      const page = await loadTodayArrangements(supabase, userId, profileId, day, items.length);
      if (!alive.current) return;
      if (day !== careRecordToday()) { setReload(n => n + 1); return; }
      setItems(current => [...current, ...page.arrangements.filter(row => !current.some(item => item.id === row.id))]);
      setReports(current => [...current, ...page.reports.filter(row => !current.some(item => item.id === row.id))]); setMore(page.more);
    } catch { if (alive.current) setError("無法載入其他安排，請再試一次。"); }
    finally { if (alive.current) setPaging(false); }
  }
  function renderItems(rows: CareArrangement[]) {
    return <ul className="care-arrangement-list">{rows.map(item => {
      const current = reports.find(row => row.arrangement_id === item.id);
      return <li key={item.id}><div className="care-arrangement-heading"><span className="care-arrangement-time">{item.scheduled_time?.slice(0, 5) || "未指定時間"}</span><h3>{current?.arrangement_snapshot.title || item.title}</h3></div>
        {item.description && <p className="care-note-text">{item.description}</p>}
        <p className={`care-arrangement-status ${current?.status === "completed" ? "is-reported" : ""}`}>{arrangementStatus(item, current)}</p>
        {current && <><p className="care-muted care-small">{current.reported_by === userId ? "你" : "回報者"}於 <time dateTime={current.reported_at}>{new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(current.reported_at))}</time> 回報（非實際活動時間）{current.version > 1 ? " · 已更正" : ""}</p>{current.notes && <p className="care-note-text">{current.notes}</p>}</>}
        {item.requires_confirmation && <div className="care-arrangement-actions">{current?.status !== "completed" && <button type="button" className="care-button" disabled={saving || paging || state !== "ready"} aria-label={`${item.title}：${item.category === "medication" ? "回報已服用" : "回報完成"}`} onClick={() => report(item, "completed", current?.notes || "")}>{saving ? "儲存中…" : item.category === "medication" ? "✓ 回報已服用" : "✓ 完成"}</button>}<button type="button" className="care-text-button" disabled={saving || paging || state !== "ready"} aria-label={`${item.title}：${current ? "更正回報" : "未執行或稍後回報"}`} onClick={() => { setError(""); setEditor(item); }}>{current ? "更正回報" : "未執行／稍後回報"}</button></div>}
      </li>;
    })}</ul>;
  }
  return <CareCard title="今日照護安排" className="care-arrangements">
    <div className="care-arrangements-toolbar"><time dateTime={day}>{day.replaceAll("-", "/")}（台灣時間）</time><button type="button" className="care-button care-button-secondary" disabled={state !== "ready" || saving || paging} onClick={() => { setError(""); setEditor("new"); }}>＋ 新增安排</button></div>
    <p className="care-muted">尚未回報不代表沒有執行；完成狀態僅表示使用者已回報。</p>
    {notice && <p className="care-notice" role="status">{notice}</p>}
    {error && !editor && <p role="alert" className="care-notice care-notice-error">{error}<button type="button" className="care-text-button" disabled={saving} onClick={() => setReload(n => n + 1)}>重新讀取</button></p>}
    {state === "loading" ? <p className="care-muted" role="status">正在讀取今日安排…</p> : state !== "ready" ? <div className="care-notice care-notice-error" role="alert"><p>{state === "setup" ? "日常照護安排尚待資料庫設定。既有紀錄與看診功能仍可使用。" : "無法讀取今日安排，請稍後再試。"}</p><button type="button" className="care-text-button" onClick={() => setReload(n => n + 1)}>重新讀取</button></div> : <>
      {!items.length && <p className="care-muted">今天沒有排定的安排。可以依需要新增，不必每天重建。</p>}
      {renderItems(items.filter(item => item.scheduled_time))}
      {items.some(item => !item.scheduled_time) && <><h3 className="care-other-arrangements">今日其他安排</h3>{renderItems(items.filter(item => !item.scheduled_time))}</>}
      {more && <button type="button" className="care-text-button" disabled={paging || saving} onClick={loadMore}>{paging ? "讀取中…" : "載入其他安排"}</button>}
    </>}
    {editor && <CareDialog title={`${editor === "new" ? "新增日常照護安排" : "更正今日回報"} · ${profileName}`} closeLabel="關閉照護安排" busy={saving} onClose={() => setEditor(null)}>{editor === "new" ? <ArrangementForm saving={saving} error={error} onSave={create} onClose={() => setEditor(null)} /> : <ReportForm item={editor} previous={reports.find(row => row.arrangement_id === editor.id)} saving={saving} error={error} onSave={(status, notes) => report(editor, status, notes)} onClose={() => setEditor(null)} />}</CareDialog>}
  </CareCard>;
}
