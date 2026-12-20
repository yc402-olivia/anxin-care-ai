import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyProfile, type ElderlyProfile } from "./profiles";
import type { CareSchedule, ScheduleInput, ScheduleAssignee, ScheduleReport } from "./scheduleModel";
import type { ReportStatus } from "./arrangements";
import type { AppRecord, AppRecordInput, AuthorizedReminder, Measurement, MeasurementInput, Metric, RecordGroup, RecordRevision, SpaceContext, SpaceMember } from "./part2Model";
export interface CareAppService {
  mode: "demo" | "live";
  schedules(profile:string):Promise<CareSchedule[]>;
  scheduleReports(profile:string,from:string,until:string):Promise<ScheduleReport[]>;
  scheduleAssignees(profile:string):Promise<ScheduleAssignee[]>;
  saveSchedule(profile:string,input:ScheduleInput,id:string,version?:number,active?:boolean):Promise<CareSchedule>;
  saveScheduleReport(profile:string,arrangement:string,day:string,id:string,status:ReportStatus,notes:string,version?:number,actualTime?:string|null):Promise<ScheduleReport>;
  profiles?: () => Promise<ElderlyProfile[]>;
  invitations?: () => Promise<SpaceMember[]>;
  respondInvitation?: (id:string,accept:boolean) => Promise<void>;
  reminders(profile:string,offset?:number):Promise<AuthorizedReminder[]>;
  context(profile: string): Promise<SpaceContext>;
  records(profile: string, day: string, group: RecordGroup, offset?: number): Promise<AppRecord[]>;
  saveRecord(profile: string, input: AppRecordInput, id: string, version?: number): Promise<AppRecord>;
  history(id: string): Promise<RecordRevision[]>;
  measurements(profile: string, metric: Metric): Promise<Measurement[]>;
  saveMeasurement(profile: string, input: MeasurementInput, id: string): Promise<Measurement>;
  members(profile: string): Promise<SpaceMember[]>;
  invite(profile: string, userId: string, role: "admin" | "caregiver"): Promise<void>;
  changeMember(profile: string, id: string, action: "role" | "revoke" | "grant", role?: "admin" | "caregiver", allowed?: boolean): Promise<void>;
}
export function apiCareService(client: SupabaseClient | null): CareAppService {
  async function request<T>(resource: string, query = "", data?: object, method = "POST"): Promise<T> {
    const session = await client?.auth.getSession();
    const token = session?.data.session?.access_token;
    if (!token) throw new Error("請先登入，再使用正式資料功能。");
    let response: Response;
    try { response = await fetch(`/api/${resource}${query}`, { method: data ? method : "GET", headers: { Authorization: `Bearer ${token}`, ...(data ? { "Content-Type": "application/json" } : {}) }, ...(data ? { body: JSON.stringify(data) } : {}), cache: "no-store", signal: AbortSignal.timeout(15000) }); }
    catch { throw new Error("無法連線，請稍後重試；未儲存的輸入仍保留。"); }
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || !("data" in body)) throw Object.assign(new Error(body?.error?.message || "資料服務尚未就緒，請稍後重試。"),{status:response.status});
    return body.data as T;
  }
  return {
    mode: "live",
    schedules:async profile=>{
      const rows:CareSchedule[]=[];for(let offset=0;offset<=10000;offset+=100){const page=await request<CareSchedule[]>("care-arrangements",`?elderly_profile_id=${encodeURIComponent(profile)}&limit=100&offset=${offset}`);rows.push(...page);if(page.length<100)return rows;}throw new Error("安排過多，無法完整載入；請聯絡管理者。");
    },
    scheduleReports:async(profile,from,until)=>{
      const rows:ScheduleReport[]=[];for(let offset=0;offset<=10000;offset+=100){const page=await request<ScheduleReport[]>("care-arrangements",`?view=reports&elderly_profile_id=${encodeURIComponent(profile)}&from=${from}&until=${until}&limit=100&offset=${offset}`);rows.push(...page);if(page.length<100)return rows;}throw new Error("回報紀錄過多，無法完整載入。");
    },
    scheduleAssignees:profile=>request("care-arrangements",`?view=assignees&elderly_profile_id=${encodeURIComponent(profile)}`),
    saveSchedule:(profile,input,id,version,active=true)=>request("care-arrangements","",{id,elderly_profile_id:profile,rule:input,...(version?{expected_version:version}:{}),is_active:active},version?"PATCH":"POST"),
    saveScheduleReport:(profile,arrangement,day,id,status,notes,version)=>request("care-arrangements","",{action:"report",id,elderly_profile_id:profile,arrangement_id:arrangement,scheduled_date:day,status,notes,...(version?{expected_version:version}:{})}),
    reminders:(id,offset=0)=>request("care-reminders",`?elderly_profile_id=${encodeURIComponent(id)}&offset=${offset}`),
    invitations:async()=>{
      const session=await client?.auth.getSession();const user=session?.data.session?.user.id;if(!user)throw new Error("請先登入。");
      const rows:SpaceMember[]=[];
      for(let offset=0;offset<=10000;offset+=100){const page=await request<SpaceMember[]>("family-members",`?limit=100&offset=${offset}`);rows.push(...page.filter(m=>m.user_id===user&&m.status==="invited"));if(page.length<100)return rows;}
      throw new Error("邀請清單過多，請稍後再試。");
    },
    respondInvitation:(id,accept)=>request("family-members","",{id,action:accept?"accept":"decline"},"PATCH").then(()=>{}),
    profiles: async () => {
      const rows:ElderlyProfile[]=[];
      for(let offset=0;offset<=10000;offset+=100){
        const page=await request<Partial<ElderlyProfile>[]>("elders",`?limit=100&offset=${offset}`);
        rows.push(...page.map(p=>({...emptyProfile,user_id:"",archived_at:null,created_at:p.updated_at||"",updated_at:"",...p}) as ElderlyProfile));
        if(page.length<100)return rows;
      }
      throw new Error("可存取空間過多，請縮小查詢範圍。");
    },
    context: id => request("space-members", `?elderly_profile_id=${encodeURIComponent(id)}&context=true`),
    records: (id, day, group, offset = 0) => request("care-records", `?elderly_profile_id=${encodeURIComponent(id)}&date=${day}&group=${group}&offset=${offset}`),
    saveRecord: (profile, input, id, version) => request("care-records", "", version ? { ...input, id, expected_version: version } : { ...input, id, elderly_profile_id: profile }, version ? "PATCH" : "POST"),
    history: id => request("record-history", `?id=${encodeURIComponent(id)}`),
    measurements: async (id, metric) => {
      const rows:Measurement[]=[];
      for(let offset=0;offset<=10000;offset+=100){
        const page=await request<Measurement[]>("health-measurements",`?elderly_profile_id=${encodeURIComponent(id)}&measurement_type=${metric}&limit=100&offset=${offset}`);
        rows.push(...page);if(page.length<100)return rows;
      }
      throw new Error("此期間量測過多，無法完整彙整；不顯示部分資料的平均值。");
    },
    saveMeasurement: (profile, input, id) => request("health-measurements", "", { ...input, id, elderly_profile_id: profile }),
    members: id => request("space-members", `?elderly_profile_id=${encodeURIComponent(id)}`),
    invite: (profile, user, role) => request("space-members", "", { elderly_profile_id: profile, user_id: user, role }).then(() => {}),
    changeMember: (profile, id, action, role, allowed) => request("space-members", "", { elderly_profile_id: profile, id, action, ...(role ? { role } : {}), ...(allowed !== undefined ? { allowed } : {}) }, "PATCH").then(() => {}),
  };
}
