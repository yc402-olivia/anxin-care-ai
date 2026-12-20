"use client";

import { useId } from "react";
import { CareCard } from "./components";

export function CareInstructionsField({ value, defaultValue, onChange }: { value?: string; defaultValue?: string; onChange?: (value: string) => void }) {
  const id = useId();
  return <div className="care-field"><label htmlFor={id}>特別照護注意事項 <small>（選填）</small></label>
    <small id={`${id}-description`} className="care-muted">記錄照護時需要特別留意的事情，讓家人與照護者更容易了解照護對象的需求。</small>
    <textarea id={id} name="care_notes" value={value} defaultValue={defaultValue} onChange={onChange ? e => onChange(e.target.value) : undefined} aria-describedby={`${id}-description`} maxLength={2000} rows={4} placeholder="例如：夜間起床需要攙扶、外出需要輪椅、聽力較弱、喝水容易嗆到、需要提醒喝水……" />
  </div>;
}

export function EmptyCareInstructionsState({ onEdit }: { onEdit: () => void }) {
  return <button type="button" className="care-text-button care-add-instructions" onClick={onEdit}>＋ 新增照護注意事項</button>;
}

export function CareInstructionsCard({ notes, onEdit, editable = true }: { notes: string; onEdit: () => void; editable?: boolean }) {
  if (!notes.trim()) return editable ? <EmptyCareInstructionsState onEdit={onEdit} /> : <p className="care-muted">尚未填寫照護注意事項。</p>;
  return <CareCard title="照護提醒" className="care-instructions-card"><span className="care-instructions-icon" aria-hidden="true">i</span><p className="care-note-text">{notes}</p>{editable&&<button type="button" className="care-text-button" onClick={onEdit}>編輯注意事項</button>}</CareCard>;
}
