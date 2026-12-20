"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CareCard, CareDialog } from "./components";
import { careRecordToday, dailyCareCategories, loadDailyCare, saveDailyCare, validateDailyCare, type DailyCareInput, type DailyCareRecord } from "./dailyCare";

export function DailyCareQuickAction({ onOpen, disabled }: { onOpen: () => void; disabled?: boolean }) {
  return <button type="button" className="care-button care-daily-primary" disabled={disabled} onClick={onOpen}>＋ 新增今日照護紀錄</button>;
}

function DailyCareForm({ initial, saving, error, onSave, onClose }: { initial: DailyCareRecord | null; saving: boolean; error: string; onSave: (input: DailyCareInput, id: string) => void; onClose: () => void }) {
  const id = useRef(initial?.id || crypto.randomUUID());
  const [validation, setValidation] = useState("");
  return <form className="care-profile-form" noValidate onSubmit={e => {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const input = { record_date: String(fields.get("record_date") || ""), category: String(fields.get("category") || "general") as DailyCareInput["category"], notes: String(fields.get("notes") || "") };
    const problem = validateDailyCare(input);
    setValidation(problem || "");
    if (!problem) onSave(input, id.current);
  }}><p className="care-muted">記下今天的照護與觀察，不會改動固定照護資料或醫囑。</p><fieldset disabled={saving}>
    <label className="care-field"><span>紀錄日期 <small>（台灣時間）</small></span><input type="date" name="record_date" defaultValue={initial?.record_date || careRecordToday()} min="1800-01-01" max={careRecordToday()} required /></label>
    <label className="care-field"><span>紀錄類型</span><select name="category" defaultValue={initial?.category || "general"}>{Object.entries(dailyCareCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    <label className="care-field"><span>照護內容或觀察 *</span><textarea name="notes" defaultValue={initial?.notes || ""} required rows={5} maxLength={4000} placeholder="例如：今天走路比平常不穩、上下床需要協助；也可以記下飲食、喝水、用藥或睡眠情況。" /></label>
  </fieldset>{(validation || error) && <p className="care-notice care-notice-error" role="alert">{validation || error}</p>}<div className="care-form-actions"><button type="button" className="care-button care-button-secondary" disabled={saving} onClick={onClose}>取消</button><button className="care-button" disabled={saving}>{saving ? "儲存中…" : "儲存紀錄"}</button></div></form>;
}

export function DailyCareRecords({ supabase, userId, profileId, profileName, children }: { supabase: SupabaseClient | null; userId: string | null; profileId: string; profileName: string; children?: ReactNode }) {
  const [records, setRecords] = useState<DailyCareRecord[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "setup" | "error">("loading");
  const [more, setMore] = useState(false);
  const [paging, setPaging] = useState(false);
  const [pageError, setPageError] = useState("");
  const [reload, setReload] = useState(0);
  const [editor, setEditor] = useState<DailyCareRecord | "new" | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const alive = useRef(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(async () => {
      if (!supabase || !userId) { if (!cancelled) setState("setup"); return; }
      const result = await loadDailyCare(supabase, userId, profileId);
      if (cancelled) return;
      setRecords(result.records); setMore(result.more); setState("ready");
    }).catch(problem => {
      if (!cancelled) setState(["PGRST205", "42P01", "PGRST204", "42703"].includes(problem.code) ? "setup" : "error");
    });
    return () => { cancelled = true; };
  }, [supabase, userId, profileId, reload]);

  async function loadMore() {
    if (!supabase || !userId || paging) return;
    setPaging(true); setPageError("");
    try {
      const result = await loadDailyCare(supabase, userId, profileId, records.length);
      if (!alive.current) return;
      setRecords(current => [...current, ...result.records.filter(row => !current.some(r => r.id === row.id))]); setMore(result.more);
    } catch { if (alive.current) setPageError("無法載入較早的紀錄，請再試一次。"); }
    finally { if (alive.current) setPaging(false); }
  }
  async function save(input: DailyCareInput, id: string) {
    if (!supabase || !userId || !editor || inFlight.current) return;
    inFlight.current = true; setSaving(true); setError("");
    try {
      await saveDailyCare(supabase, userId, profileId, id, input, editor !== "new");
      if (!alive.current) return;
      setEditor(null); setNotice("照護紀錄已儲存。"); setState("loading"); setPageError(""); setReload(n => n + 1);
    } catch { if (alive.current) setError("紀錄沒有儲存成功，填寫內容仍保留，請稍後再試。"); }
    finally { inFlight.current = false; if (alive.current) setSaving(false); }
  }
  return <div className="care-daily-records">
    <DailyCareQuickAction disabled={state !== "ready"} onOpen={() => { setError(""); setNotice(""); setEditor("new"); }} />
    {children}
    <CareCard title="每日照護紀錄">
      {notice && <p className="care-notice" role="status">{notice}</p>}
      {state === "loading" ? <p role="status" className="care-muted">正在讀取照護紀錄…</p> : state !== "ready" ? <div role="alert" className="care-notice care-notice-error"><p>{state === "setup" ? "每日照護紀錄尚待資料庫設定，請先套用資料庫更新。既有照護資料仍可使用。" : "無法讀取照護紀錄，請稍後再試。"}</p><button type="button" className="care-button care-button-secondary" onClick={() => { setState("loading"); setReload(n => n + 1); }}>重新讀取</button></div> : <>
        {!records.length ? <p className="care-muted">還沒有照護紀錄。從今天的飲食、喝水或一項觀察開始記下來。</p> : <ol className="care-timeline">{records.map(record => <li key={record.id}><span className="care-timeline-mark" aria-hidden="true">記</span><div><time dateTime={record.record_date}>{record.record_date.replaceAll("-", "/")}</time><h3>{dailyCareCategories[record.category]}</h3><p className="care-note-text">{record.notes}</p><button type="button" className="care-text-button" aria-label={`編輯 ${record.record_date} ${dailyCareCategories[record.category]}紀錄`} onClick={() => { setError(""); setNotice(""); setEditor(record); }}>編輯紀錄</button></div></li>)}</ol>}
        {pageError && <p role="alert" className="care-notice care-notice-error">{pageError}</p>}{more && <button type="button" className="care-text-button" disabled={paging} onClick={loadMore}>{paging ? "讀取中…" : "載入較早的紀錄"}</button>}
      </>}
    </CareCard>
    {editor && <CareDialog title={`${editor === "new" ? "新增今日照護紀錄" : "編輯照護紀錄"} · ${profileName}`} closeLabel="關閉照護紀錄" busy={saving} onClose={() => setEditor(null)}><DailyCareForm initial={editor === "new" ? null : editor} saving={saving} error={error} onSave={save} onClose={() => setEditor(null)} /></CareDialog>}
  </div>;
}
