"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CareCard, CareDialog, CareEmpty } from "./components";
import type { CareText } from "./copy";
import { basicProfileFromForm, calendarDate, detailsReady, relationshipOptions, validateBasicProfile, validateProfileDetails, type BasicProfileInput, type CareTeamMember, type ElderlyProfile, type ProfileDetailsInput } from "./profiles";
import { CareInstructionsField } from "./CareInstructions";
import { ChronicConditionSelector, MedicationAllergySelector } from "./CareInfoFields";
import { relationshipLabel, relationshipValue, validRelationship, validateMedicationAllergies } from "./creation";

function TextField({ name, label, value = "", area = false, required = false, max = 120, type = "text" }: {
  name: string; label: string; value?: string; area?: boolean; required?: boolean; max?: number; type?: string;
}) {
  return <label className="care-field"><span>{label}{!required && <small>（選填）</small>}</span>
    {area ? <textarea name={name} defaultValue={value} required={required} rows={3} maxLength={max} /> : <input name={name} type={type} defaultValue={value} required={required} maxLength={max} />}
  </label>;
}

/** Basic management fields stay separate from legacy notes and structured details. */
export function ElderProfileForm({ initial, onSave, onCancel, saving, error, children, managing = false, basicExtras }: {
  initial?: BasicProfileInput; onSave: (basic: BasicProfileInput, fields: FormData) => void;
  onCancel: () => void; saving: boolean; error: string; children?: ReactNode; managing?: boolean; basicExtras?: ReactNode;
}) {
  const [validation, setValidation] = useState("");
  const basicFields=(
      <section className={managing ? "care-card" : "care-basic-fields"} aria-label="基本資料">
        <TextField name="name" label="姓名或暱稱" value={initial?.name} required max={80} />
        <label className="care-field"><span>生日 <small>（選填）</small></span><input name="birth_date" type="date" defaultValue={initial?.birth_date || ""} min="1800-01-01" max={calendarDate()} /></label>
        {basicExtras}
        {!managing&&<CareInstructionsField defaultValue={initial?.care_notes || ""} />}
      </section>
  );
  return <form className="care-profile-form" noValidate onSubmit={event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const basic = basicProfileFromForm(fields);
    const problem = validateBasicProfile(basic);
    setValidation(problem || "");
    if (!problem) onSave(basic, fields);
  }}>
    {!managing && <p className="care-muted">只填姓名就能開始，其他資料之後再補。</p>}
    <fieldset disabled={saving} className={managing ? "care-management-fields" : ""}>
      {managing?<details className="family-disclosure" open><summary>基本資料</summary>{basicFields}</details>:basicFields}
      {children}
    </fieldset>
    {(validation || error) && <p className="care-notice care-notice-error" role="alert">{validation || error}</p>}
    <div className="care-form-actions"><button type="button" className="care-button care-button-secondary" disabled={saving} onClick={onCancel}>{managing ? "返回照護對象首頁" : "取消"}</button><button className="care-button" disabled={saving}>{saving ? "儲存中…" : managing ? "儲存資料" : "建立照護對象資料"}</button></div>
  </form>;
}

export function ElderProfileCard({ profile, description, t, onManage, onArchive }: { profile: ElderlyProfile; description: string; t: CareText; onManage: () => void; onArchive: () => void }) {
  return <CareCard title={profile.name} className="care-person-card"><span className="care-status-pill">{t.active}</span><p className="care-muted">{description}</p><p className="care-note-text">{profile.care_notes || t.noNotes}</p><div className="care-person-actions"><button type="button" className="care-button care-button-secondary" onClick={onManage}>管理照護資料</button><button type="button" className="care-text-button" onClick={onArchive}>{t.archive}</button></div></CareCard>;
}

export function ProfileCompletionCard({ saving, error, onDismiss, onComplete }: { saving: boolean; error: string; onDismiss: () => void; onComplete: () => void }) {
  return <CareCard title="完善照護資料" className="care-completion-card"><button className="care-icon-button" type="button" aria-label="暫時關閉完善資料提醒" disabled={saving} onClick={onDismiss}>×</button><p>補充健康背景與緊急聯絡資訊，<br />讓家人和照護者更容易了解照護對象的需求。</p><button type="button" className="care-button" disabled={saving} onClick={onComplete}>完善資料</button>{error && <p className="care-notice care-notice-error" role="alert">{error}</p>}</CareCard>;
}

function GeneralAllergies({profile}:{profile:ElderlyProfile}) {
  const [allergyStatus, setAllergyStatus] = useState(profile.allergy_status || (profile.allergies ? "known" : "unknown"));
  return <>
    <label className="care-field"><span>一般過敏</span><select name="allergy_status" value={allergyStatus} onChange={e => setAllergyStatus(e.target.value as typeof allergyStatus)}><option value="unknown">尚未確認</option><option value="none">沒有已知過敏</option><option value="known">有已知過敏</option></select></label>
    <div hidden={allergyStatus !== "known"}><TextField name="allergies" label="已知過敏內容" value={profile.allergies} required={allergyStatus === "known"} area max={2000} /></div>
    {allergyStatus !== "known" && profile.allergies && <p className="care-muted">原有過敏備註仍會保留，切回「有已知過敏」即可查看。</p>}
  </>;
}

export function HealthBackgroundSection({ profile, conditions, onConditions, onPending }: { profile: ElderlyProfile; conditions: string[]; onConditions: (conditions: string[]) => void; onPending?: (text: string) => void }) {
  return <CareCard title="健康背景">
    <ChronicConditionSelector value={conditions} onChange={onConditions} onPending={onPending} />
    <TextField name="medical_conditions" label="醫療備註（保留原有內容）" value={profile.medical_conditions} area max={2000} />

    <TextField name="mobility_notes" label="行動協助備註" value={profile.mobility_notes} area max={2000} />
    <TextField name="dietary_notes" label="飲食注意事項" value={profile.dietary_notes} area max={2000} />
  </CareCard>;
}

export function EmergencyContactSection({ profile }: { profile: ElderlyProfile }) {
  return <CareCard title="緊急聯絡人"><TextField name="emergency_name" label="聯絡人姓名" value={profile.emergency_name} /><TextField name="emergency_relationship" label="與照護對象的關係" value={profile.emergency_relationship} max={80} /><TextField name="emergency_phone" label="聯絡電話" value={profile.emergency_phone} type="tel" max={120} /></CareCard>;
}

export function CareTeamSection({ profile, members, status, onRetry, onAdd, onEdit }: { profile: ElderlyProfile; members: CareTeamMember[]; status: "loading" | "ready" | "error"; onRetry: () => void; onAdd: () => void; onEdit: (member: CareTeamMember) => void }) {
  return <CareCard title="聯絡人名冊"><p className="care-muted">記錄實際參與照護的家人與專業照護者。這是照護名冊，不會自動建立登入帳號、寄出邀請或開放資料權限。</p>
    {profile.primary_caregiver && <p className="care-account-scope care-note-text">原有照護者備註：{profile.primary_caregiver}（保留舊資料；請從名冊指定主要照護者）</p>}
    {status === "loading" ? <p role="status">正在讀取照護團隊…</p> : status === "error" ? <div className="care-notice care-notice-error" role="alert"><p>無法讀取照護團隊，尚未變更原有指定。</p><button type="button" className="care-button care-button-secondary" onClick={onRetry}>重新讀取</button></div> : <>
      {!members.length && <CareEmpty title="尚未加入照護成員" text="先加入實際照護的家人或專業照護者，再指定主要照護者。" />}
      {["family", "professional"].map(role => <div className="care-team-group" key={role}><h3>{role === "family" ? "家庭聯絡人" : "專業照護聯絡人"}</h3>{!members.some(m => m.role === role) ? <p className="care-muted">尚無成員</p> : <ul>{members.filter(m => m.role === role).map(m => <li key={m.id}><div><strong>{m.name}</strong><small>{relationshipOptions[m.relationship as keyof typeof relationshipOptions]}{m.id === profile.primary_caregiver_member_id && " · 主要照護者"}</small></div><button type="button" className="care-text-button" onClick={() => onEdit(m)}>編輯成員</button></li>)}</ul>}</div>)}
      <label className="care-field"><span>主要照護者</span><select name="primary_caregiver_member_id" defaultValue={profile.primary_caregiver_member_id || ""}><option value="">尚未指定</option>{members.map(m => <option key={m.id} value={m.id}>{m.name} · {relationshipOptions[m.relationship as keyof typeof relationshipOptions]}</option>)}</select></label><p className="care-muted">指定後請按頁面下方的「儲存資料」。</p>
    </>}
    <button type="button" className="care-button care-button-secondary" disabled={status !== "ready"} onClick={onAdd}>＋ 新增聯絡人</button>
  </CareCard>;
}

function CareMemberForm({ initial, onSave, onClose, saving, error }: { initial: CareTeamMember | null; onSave: (input: Pick<CareTeamMember, "name" | "role" | "relationship">) => void; onClose: () => void; saving: boolean; error: string }) {
  const [role, setRole] = useState(initial?.role || "family");
  const [validation, setValidation] = useState("");
  return <form className="care-profile-form" noValidate onSubmit={e => {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const name = String(fields.get("member_name") || "").trim();
    if (!name || name.length > 80) { setValidation("請輸入 1–80 字的成員姓名。"); return; }
    setValidation("");
    onSave({ name, role, relationship: role === "professional" ? "caregiver" : String(fields.get("relationship") || "other") });
  }}><fieldset disabled={saving}><TextField name="member_name" label="成員姓名" value={initial?.name} required max={80} /><label className="care-field"><span>成員類型</span><select value={role} onChange={e => setRole(e.target.value as typeof role)}><option value="family">家人成員</option><option value="professional">專業照護者</option></select></label>{role === "family" && <label className="care-field"><span>與照護對象的關係</span><select name="relationship" defaultValue={initial?.role === "family" ? initial.relationship : "other"}>{Object.entries(relationshipOptions).filter(([value]) => value !== "caregiver").map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>}</fieldset>{(validation || error) && <p role="alert" className="care-notice care-notice-error">{validation || error}</p>}<div className="care-form-actions"><button type="button" className="care-button care-button-secondary" onClick={onClose} disabled={saving}>取消</button><button className="care-button" disabled={saving}>{saving ? "儲存中…" : "儲存成員"}</button></div></form>;
}

export function ElderProfileManager({ profile, supabase, userId, onSaved, onBack, focusNotes = false, focusTeam = false }: { profile: ElderlyProfile; supabase: SupabaseClient | null; userId: string | null; onSaved: (profile: ElderlyProfile) => void; onBack: () => void; focusNotes?: boolean; focusTeam?:boolean }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(()=>{if(focusTeam)container.current?.querySelector<HTMLElement>("[data-team] summary")?.focus();},[focusTeam]);
  useEffect(() => { if (focusNotes) container.current?.querySelector<HTMLTextAreaElement>('textarea[name="care_notes"]')?.focus(); }, [focusNotes]);
  const [members, setMembers] = useState<CareTeamMember[]>([]);
  const [teamStatus, setTeamStatus] = useState<"loading" | "ready" | "error">("loading");
  const [reload, setReload] = useState(0);
  const [conditions, setConditions] = useState(profile.chronic_conditions || []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [memberEditor, setMemberEditor] = useState<CareTeamMember | "new" | null>(null);
  const [memberSaving, setMemberSaving] = useState(false);
  const [memberError, setMemberError] = useState("");
  const wizardReady = Array.isArray(profile.medication_allergies);
  const [drugStatus, setDrugStatus] = useState(profile.medication_allergy_status || "unknown");
  const [drugs, setDrugs] = useState(profile.medication_allergies || []);
  const [drugConfirmed, setDrugConfirmed] = useState(profile.medication_allergy_confirmed || false);
  const [pendingDrug, setPendingDrug] = useState("");
  const [pendingCondition, setPendingCondition] = useState("");
  const ready = detailsReady(profile);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!supabase || !userId || !ready) { if (!cancelled) setTeamStatus("error"); return; }
      const result = await supabase.from("care_team_members").select("*").eq("user_id", userId).eq("elderly_profile_id", profile.id).order("created_at");
      if (cancelled) return;
      if (result.error) setTeamStatus("error");
      else { setMembers(result.data as CareTeamMember[]); setTeamStatus("ready"); }
    }
    load().catch(() => { if (!cancelled) setTeamStatus("error"); });
    return () => { cancelled = true; };
  }, [supabase, userId, profile.id, ready, reload]);

  async function save(basic: BasicProfileInput, fields: FormData) {
    if (!supabase || !userId || saving) return;
    const text = (key: string) => String(fields.get(key) || "").trim();
    const detail: ProfileDetailsInput = {
      ...basic, medical_conditions: text("medical_conditions"), allergies: text("allergies"), mobility_notes: text("mobility_notes"), dietary_notes: text("dietary_notes"),
      emergency_name: text("emergency_name"), emergency_phone: text("emergency_phone"), emergency_relationship: text("emergency_relationship"),
      // Mobility classification is deliberately absent: editing notes must not clear legacy data.
      chronic_conditions: conditions, allergy_status: text("allergy_status") as ProfileDetailsInput["allergy_status"],
      // If the member query failed, preserve the current assignment rather than clearing it.
      primary_caregiver_member_id: teamStatus === "ready" ? text("primary_caregiver_member_id") || null : profile.primary_caregiver_member_id || null,
    };
    const problem = ready ? validateProfileDetails(detail, profile.emergency_phone.trim()) : validateBasicProfile(basic);
    if (problem) { setError(problem); return; }
    if (ready && pendingCondition.trim()) { setError("請先加入其他疾病，或取消勾選「其他」暫不加入。"); return; }
    if (wizardReady) {
      const relationship = text("creator_relationship");
      const allergyProblem = validateMedicationAllergies(drugStatus, drugs);
      if (!validRelationship(relationshipValue(relationship))) { setError("關係請填寫 40 字以內。"); return; }
      if (allergyProblem || (drugStatus === "known" && pendingDrug.trim())) { setError(allergyProblem || "請先加入或清除尚未加入的藥物名稱。"); return; }
    }
    if (ready && teamStatus === "ready" && detail.primary_caregiver_member_id && !members.some(m => m.id === detail.primary_caregiver_member_id)) { setError("請從這位照護對象的照護團隊選擇主要照護者。"); return; }
    setSaving(true); setError("");
    try {
      const payload: Partial<ProfileDetailsInput & ElderlyProfile> = ready ? { ...detail } : basic;
      if (wizardReady) Object.assign(payload, { creator_relationship: relationshipValue(text("creator_relationship").trim()) || null, medication_allergy_status: drugStatus, medication_allergies: drugs, medication_allergy_confirmed: drugConfirmed });
      if (teamStatus !== "ready") delete payload.primary_caregiver_member_id;
      // RLS checks the current family administrator, not just the legacy original owner.
      const result = await supabase.from("elderly_profiles").update(payload).eq("id", profile.id).select().single();
      if (result.error?.code==="23514" && result.error.message.includes("creator_relationship")) {
        setError("此版本的資料庫尚未開放自訂關係。請先將「與照護對象的關係」留白，其餘資料會保留。");
        return;
      }
      if (result.error || !result.data) throw new Error("SAVE_FAILED");
      onSaved(result.data as ElderlyProfile);
    } catch { setError("資料沒有儲存成功，填寫內容仍保留，請稍後再試。"); }
    finally { setSaving(false); }
  }

  async function saveMember(input: Pick<CareTeamMember, "name" | "role" | "relationship">) {
    if (!supabase || !userId || !memberEditor || memberSaving) return;
    setMemberSaving(true); setMemberError("");
    try {
      const result = memberEditor === "new" ? await supabase.from("care_team_members").insert({ ...input, elderly_profile_id: profile.id, user_id: userId }).select().single() : await supabase.from("care_team_members").update(input).eq("id", memberEditor.id).eq("elderly_profile_id", profile.id).eq("user_id", userId).select().single();
      if (result.error || !result.data) throw new Error("SAVE_FAILED");
      const saved = result.data as CareTeamMember;
      setMembers(current => memberEditor === "new" ? [...current, saved] : current.map(m => m.id === saved.id ? saved : m));
      setMemberEditor(null);
    } catch { setMemberError("成員沒有儲存成功，請稍後再試。"); }
    finally { setMemberSaving(false); }
  }

  return <div ref={container} className="care-profile-management">
    {!ready && <p role="status" className="care-notice">進階照護資料尚待資料庫設定；目前可編輯基本資料，既有健康與聯絡資料不會被清除。</p>}
    <ElderProfileForm initial={profile} managing onSave={save} onCancel={onBack} saving={saving || memberSaving} error={error} basicExtras={wizardReady && <label className="care-field"><span>與照護對象的關係 <small>（選填）</small></span><input name="creator_relationship" maxLength={40} placeholder="例如：女兒" defaultValue={relationshipLabel(profile.creator_relationship)}/></label>}>
      {(ready||wizardReady)&&<details className="family-disclosure"><summary>過敏資訊</summary>
      {ready&&<GeneralAllergies profile={profile}/>}
      {wizardReady && <CareCard title="藥物過敏"><MedicationAllergySelector status={drugStatus} entries={drugs} confirmed={drugConfirmed} onConfirm={setDrugConfirmed} onStatus={value => { setDrugStatus(value); setDrugConfirmed(false); }} onEntries={value => { setDrugs(value); setDrugConfirmed(false); }} onPending={setPendingDrug} /><p className="care-muted">與原有一般過敏備註分開記錄，不會覆寫舊資料。</p></CareCard>}
      </details>}
      {ready&&<details className="family-disclosure"><summary>健康背景</summary><HealthBackgroundSection profile={profile} conditions={conditions} onConditions={setConditions} onPending={setPendingCondition} /></details>}
      <details className="family-disclosure" open={focusNotes}><summary>特別照護注意事項</summary><CareInstructionsField defaultValue={profile.care_notes||""}/></details>
      {ready&&<details className="family-disclosure"><summary>緊急聯絡人</summary><EmergencyContactSection profile={profile} /></details>}
      {ready&&<details className="family-disclosure" data-team open={focusTeam}><summary>聯絡人與主要照護者</summary><CareTeamSection profile={profile} members={members} status={teamStatus} onRetry={() => { setTeamStatus("loading"); setReload(n => n + 1); }} onAdd={() => { setMemberError(""); setMemberEditor("new"); }} onEdit={m => { setMemberError(""); setMemberEditor(m); }} /></details>}
      {!ready && <CareCard title="原有照護資料"><dl className="care-information">{[["主要照護者", profile.primary_caregiver], ["醫療備註", profile.medical_conditions], ["過敏", profile.allergies], ["行動協助", profile.mobility_notes], ["飲食", profile.dietary_notes], ["緊急聯絡人", profile.emergency_name], ["電話", profile.emergency_phone]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "尚未填寫"}</dd></div>)}</dl></CareCard>}
    </ElderProfileForm>
    {memberEditor && <CareDialog title={memberEditor === "new" ? "新增聯絡人" : "編輯聯絡人"} closeLabel="關閉" busy={memberSaving} onClose={() => setMemberEditor(null)}><CareMemberForm initial={memberEditor === "new" ? null : memberEditor} onSave={saveMember} onClose={() => setMemberEditor(null)} saving={memberSaving} error={memberError} /></CareDialog>}
  </div>;
}
