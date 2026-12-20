/** Shared API boundary validation. Database constraints/RLS remain authoritative. */
export class CareApiError extends Error {
  status: number; code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status=status; this.code=code; }
}
export const invalid = () => new CareApiError(400, 'INVALID_INPUT', '請檢查欄位、日期與格式。');
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  return value as Record<string, unknown>;
}
export function keys(value: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(value).some(key => !allowed.includes(key))) throw invalid();
}
export function uuid(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw invalid();
  return value;
}
export function text(value: unknown, max: number, required = false): string {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw invalid();
  return value;
}
export function choice<T extends string>(value: unknown, options: readonly T[]): T {
  if (typeof value !== 'string' || !options.includes(value as T)) throw invalid();
  return value as T;
}
export function boolean(value: unknown): boolean { if (typeof value !== 'boolean') throw invalid(); return value; }
export const taipeiDate = (date = new Date()) => new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Taipei'}).format(date);
export function date(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1800-01-01' || value > taipeiDate()) throw invalid();
  const parsed = new Date(`${value}T12:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10)!==value) throw invalid();
  return value;
}
export function page(url: URL, allowed: string[]) {
  for (const key of url.searchParams.keys()) if (!allowed.includes(key) || url.searchParams.getAll(key).length !== 1) throw invalid();
  const number = (name: string, fallback: number, min: number, max: number) => {
    const raw=url.searchParams.get(name); if (raw===null) return fallback;
    if (!/^\d+$/.test(raw) || Number(raw)<min || Number(raw)>max) throw invalid(); return Number(raw);
  };
  return { limit: number('limit',20,1,100), offset: number('offset',0,0,10000) };
}
export async function body(request: Request): Promise<Record<string,unknown>> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) throw new CareApiError(415,'JSON_REQUIRED','請使用 JSON 格式。');
  const limit=20000;
  if (Number(request.headers.get('content-length') || 0)>limit) throw new CareApiError(413,'BODY_TOO_LARGE','內容超過大小限制。');
  const reader=request.body?.getReader(); if (!reader) throw invalid();
  const decoder=new TextDecoder(); let raw='',length=0;
  try {
    while (true) {
      const chunk=await reader.read(); if (chunk.done) break;
      length+=chunk.value.byteLength;
      if (length>limit) { await reader.cancel(); throw new CareApiError(413,'BODY_TOO_LARGE','內容超過大小限制。'); }
      raw+=decoder.decode(chunk.value,{stream:true});
    }
    raw+=decoder.decode();
    try { return object(JSON.parse(raw)); } catch { throw invalid(); }
  } finally { reader.releaseLock(); }
}

export function elderInput(input: Record<string,unknown>, editing = false) {
  keys(input, editing ? ['id','name','birth_date','gender','care_notes'] : ['family_id','name','birth_date','gender','care_notes']);
  const output: Record<string,unknown>={};
  if (!editing) output.family_id=uuid(input.family_id);
  if (!editing || input.name!==undefined) output.name=text(input.name,80,true).trim();
  if (input.birth_date!==undefined) output.birth_date=input.birth_date===null ? null : date(input.birth_date);
  if (input.gender!==undefined) output.gender=input.gender===null ? null : choice(input.gender,['female','male','other','undisclosed']);
  if (input.care_notes!==undefined) output.care_notes=text(input.care_notes,2000);
  if (editing && !Object.keys(output).length) throw invalid();
  return output;
}
export function recordInput(input: Record<string,unknown>, editing = false) {
  keys(input, editing ? ['id','expected_version','record_date','event_time','category','notes','structured_data','source'] : ['id','elderly_profile_id','record_date','event_time','category','notes','structured_data','source']);
  const output: Record<string,unknown>={};
  if (!editing && input.id!==undefined) output.id=uuid(input.id);
  if (!editing) output.elderly_profile_id=uuid(input.elderly_profile_id);
  for (const field of ['record_date','category','notes']) if (!editing && input[field]===undefined) throw invalid();
  if (input.record_date!==undefined) output.record_date=date(input.record_date);
  if (input.category!==undefined) output.category=choice(input.category,['general','meals','water','medication','sleep','discomfort','activity','incident','meal','toilet','vital_sign','other','emotion']);
  if (input.notes!==undefined) output.notes=text(input.notes,4000,true);
  if (input.source!==undefined) output.source=choice(input.source,['manual','voice']);
  if (input.structured_data!==undefined) {
    const structured=object(input.structured_data);
    if (new TextEncoder().encode(JSON.stringify(structured)).length>12000) throw invalid();
    output.structured_data=structured;
  }
  if (input.event_time!==undefined) {
    if (input.event_time===null) output.event_time=null;
    else {
      const raw=text(input.event_time,40,true);
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(raw)) throw invalid();
      date(raw.slice(0,10)); // Reject calendar rollover such as February 30 before Date normalizes it.
      const when=new Date(raw);
      if (!Number.isFinite(when.getTime()) || when.getTime()>Date.now()+300000 || when.getUTCFullYear()<1800) throw invalid();
      if (output.record_date && taipeiDate(when)!==output.record_date) throw invalid();
      output.event_time=when.toISOString();
    }
  }
  if (editing && !Object.keys(output).length) throw invalid();
  return output;
}
export function version(value: unknown): number {
  if (typeof value!=='number' || !Number.isSafeInteger(value) || value<1 || value>2147483646) throw invalid();
  return value;
}
