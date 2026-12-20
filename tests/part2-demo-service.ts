// Review-only adapter. Never imported by the production entry or used to authorize real accounts.
import { demoSpaces } from "../app/care/designModel.ts";
import { recordGroups, sevenDays, taipeiDay, validateMeasurement, type AppRecord, type AppRecordInput, type Measurement, type SpaceContext, type SpaceMember } from "../app/care/part2Model.ts";
import { assessPreview, healthDetails } from "../app/care/healthMetrics.ts";
import { validateDailyCare } from "../app/care/dailyCare.ts";
import { arrangementOccursOn, type CareArrangement } from "../app/care/arrangements.ts";
import type { CareAppService } from "../app/care/part2Service";
import { isValidActualTime, normalizeSchedule, ruleOn, scheduleOccurrences, schedulePayload, validateSchedule, type CareSchedule, type ScheduleReport } from "../app/care/scheduleModel.ts";
import { shiftDay } from "../app/care/part2Model.ts";
type Row = Record<string, unknown>;
export function part2DemoService(stores: Record<string, Row[]>, user: string, persist: () => void, fail: () => boolean, failScheduleReads: () => boolean = () => false): CareAppService {
  const designs = demoSpaces(user), current = () => new Date().toISOString();
  for (const table of ["care_health_measurements", "care_space_members", "care_record_history"]) stores[table] ||= [];
  for (const design of designs) {
    if (!stores.care_space_members.some(m => m.elderly_profile_id === design.spaceId)) {
      stores.care_space_members.push({id:crypto.randomUUID(),elderly_profile_id:design.spaceId,family_id:design.spaceId,user_id:user,role:design.membership.role === "administrator" ? "admin" : "caregiver",status:"active",name:"我（示範帳號）",assigned:true});
      stores.care_space_members.push({id:crypto.randomUUID(),elderly_profile_id:design.spaceId,family_id:design.spaceId,user_id:"00000000-0000-4000-8000-000000000002",role:design.membership.role === "administrator" ? "caregiver" : "admin",status:"active",name:"示範照護夥伴",assigned:true});
    }
    // A separate seed marker avoids regenerating samples after a user removes a value.
    const seedKey = `part2-health:${design.spaceId}`;
    stores.care_demo_seeded ||= [];
    if (!stores.care_demo_seeded.some(row => row.id === seedKey)) {
      sevenDays().forEach((day,i) => {
        for (const [kind,value,unit] of [["blood_pressure",{systolic:[126,126,127,125,129,126,123][i],diastolic:[78,78,78,78,80,77,77][i]},"mmHg"],["pulse",{value:[72,73,70,72,75,71,71][i]},"bpm"],["weight",{value:[56.4,56.3,56.5,56.3,56.2,56.4,56.3][i]},"kg"],["oxygen_saturation",{value:[97,98,98,97,98,98,97][i]},"%"]] as const) {
          stores.care_health_measurements.push({id:crypto.randomUUID(),elderly_profile_id:design.spaceId,measurement_type:kind,value,unit,measured_at:`${day}T00:00:00+08:00`,created_by:user,created_at:current(),updated_at:current()});
        }
      });
      stores.care_demo_seeded.push({id:seedKey});
    }
  }
  function context(profile: string): SpaceContext {
    const person=stores.elderly_profiles.find(p => p.id===profile && p.user_id===user);
    if (!person) throw new Error("找不到可存取的展示空間。");
    let m=stores.care_space_members.find(m => m.elderly_profile_id===profile && m.user_id===user);
    if (!m && !designs.some(d=>d.spaceId===profile)) {
      m={id:crypto.randomUUID(),elderly_profile_id:profile,family_id:profile,user_id:user,role:"admin",status:"active",name:"我（示範帳號）",assigned:true}; stores.care_space_members.push(m);
    }
    if (!m || m.status!=="active" || (m.role!=="admin" && (!m.assigned || person.archived_at))) throw Object.assign(new Error("此展示空間的權限已撤銷。"),{status:403});
    return {family_id:profile,elderly_profile_id:profile,user_id:user,role:m.role as SpaceContext["role"],can_manage:m.role==="admin",can_contribute:m.role!=="member"&&!person.archived_at};
  }
  function write(profile: string, admin=false) { const c=context(profile); if (admin ? !c.can_manage : !c.can_contribute) throw new Error("沒有執行此操作的權限。"); if (fail()) throw new Error("模擬儲存失敗：輸入內容仍保留。"); return c; }
  const normalize=(row:Row) => ({...row,created_by:row.created_by || user,event_time:row.event_time || null,source:row.source || "manual",version:row.version || 1}) as AppRecord;
  function atomic<T>(operation:()=>T):T{const before=structuredClone(stores);try{const result=operation();persist();return structuredClone(result);}catch(error){Object.assign(stores,before);throw error;}}
  function scheduleRows(profile:string){context(profile);return structuredClone(stores.care_arrangements.filter(r=>r.elderly_profile_id===profile)) as unknown as CareSchedule[];}
  return {
    mode:"demo", context:async id=>context(id),
    schedules:async profile=>{
      if(failScheduleReads())throw new Error("測試：無法讀取照護安排，請重試。");
      return scheduleRows(profile);
    },
    scheduleReports:async(profile,from,until)=>{context(profile);return structuredClone(stores.care_arrangement_reports.filter(r=>r.elderly_profile_id===profile&&String(r.scheduled_date)>=from&&String(r.scheduled_date)<=until)) as unknown as ScheduleReport[];},
    scheduleAssignees:async profile=>{const c=context(profile);if(!c.can_contribute)throw new Error("沒有新增照護安排的權限。");return stores.care_space_members.filter(m=>m.elderly_profile_id===profile&&m.status==="active"&&(m.role==="admin"||m.role==="caregiver"&&m.assigned)).map(m=>({user_id:String(m.user_id),name:String(m.name)}));},
    saveSchedule:async(profile,input,id,version,active=true)=>{
      const c=write(profile),problem=validateSchedule(input);if(problem)throw new Error(problem);
      const allowed=stores.care_space_members.filter(m=>m.elderly_profile_id===profile&&m.status==="active"&&(m.role==="admin"||m.role==="caregiver"&&m.assigned)).map(m=>m.user_id);
      if(input.assigned_members.some(id=>!allowed.includes(id)))throw new Error("負責人尚未獲此對象授權。");
      return atomic(()=>{
        const old=stores.care_arrangements.find(r=>r.id===id),payload=schedulePayload(input);
        if(old){
          if(old.elderly_profile_id!==profile||(old.created_by||old.user_id)!==user&&!c.can_manage)throw new Error("無法修改其他人的安排。");
          const previous=old as unknown as CareSchedule;
          if(!version){const existing=normalizeSchedule(previous);if(JSON.stringify(schedulePayload(existing))===JSON.stringify(payload)&&old.is_active===active)return previous;throw new Error("安排已存在，請重新讀取。");}
          if((old.version||1)!==version)throw new Error("安排已由其他操作更新，請重新讀取。");
          const versions=previous.versions||[{version:1,effective_day:previous.effective_from,rule:normalizeSchedule(previous)}],next=Number(old.version||1)+1;
          Object.assign(old,payload,{is_active:active,version:next,created_by:old.created_by||old.user_id,updated_at:current(),versions:[...versions,{version:next,effective_day:shiftDay(taipeiDay(),1),rule:{...payload,is_active:active}}]});
          return old as unknown as CareSchedule;
        }
        if(version)throw new Error("找不到安排。");
        const row={...payload,id,elderly_profile_id:profile,user_id:user,created_by:user,is_active:active,version:1,created_at:current(),updated_at:current(),versions:[{version:1,effective_day:input.effective_from,rule:{...payload,is_active:active}}]};stores.care_arrangements.push(row);return row;
      });
    },
    saveScheduleReport:async(profile,arrangement,day,id,status,notes,version,actualTime)=>{
      const c=write(profile),item=scheduleOccurrences(scheduleRows(profile),day).find(r=>r.schedule_id===arrangement);
      if(!item||day!==taipeiDay()||!item.rule.requires_confirmation||!["completed","not_done","pending_later"].includes(status)||notes.length>2000)throw new Error("此安排今天無法回報。");
      if(actualTime&&(status!=="completed"||!isValidActualTime(actualTime,day)))throw new Error("實際執行時間無效。");
      return atomic(()=>{
        const previous=stores.care_arrangement_reports.find(r=>r.arrangement_id===arrangement&&r.scheduled_date===day);
        const executionTime=status==="completed"?(actualTime===undefined?previous?.actual_time??null:actualTime):null;
        if(previous){if(previous.reported_by!==user&&!c.can_manage)throw new Error("無法更正其他人的回報。");if(!version){if(previous.id===id&&previous.status===status&&previous.notes===notes&&(previous.actual_time??null)===executionTime)return previous as unknown as ScheduleReport;throw new Error("此日已回報，請重新讀取。");}if(previous.version!==version||previous.id!==id)throw new Error("回報已變更，請重新讀取。");}
        else if(version)throw new Error("找不到回報。");
        stores.care_arrangement_report_revisions||=[];
        const report={...(previous||{}),id,arrangement_id:arrangement,elderly_profile_id:profile,user_id:user,scheduled_date:day,status,notes,reported_by:previous?.reported_by||user,reported_at:previous?.reported_at||current(),arrangement_snapshot:previous?.arrangement_snapshot||{...item.rule,id:arrangement,elderly_profile_id:profile},actual_time:executionTime,version:Number(previous?.version||0)+1,created_at:previous?.created_at||current(),updated_at:current()};
        stores.care_arrangement_report_revisions.push({id:crypto.randomUUID(),report_id:id,previous_status:previous?.status||null,previous_notes:previous?.notes||null,new_status:status,new_notes:notes,previous_actual_time:previous?.actual_time??null,new_actual_time:executionTime,actor_user_id:user,version:report.version});
        if(previous)Object.assign(previous,report);else stores.care_arrangement_reports.push(report);return report as unknown as ScheduleReport;
      });
    },
    reminders:async(profile,offset=0)=>{context(profile);return structuredClone(stores.care_arrangements.filter(r=>r.elderly_profile_id===profile&&arrangementOccursOn(r as CareArrangement,taipeiDay())).slice(offset,offset+20)) as never;},
    invitations:async()=>structuredClone(stores.care_space_members.filter(m=>m.user_id===user&&m.status==="invited")) as SpaceMember[],
    respondInvitation:async(id,accept)=>{if(fail())throw new Error("模擬儲存失敗。");const row=stores.care_space_members.find(m=>m.id===id&&m.user_id===user&&m.status==="invited");if(!row)throw new Error("找不到邀請。");row.status=accept?"active":"revoked";row.assigned=row.role==="admin";persist();},
    records:async (profile,day,group,offset=0)=>{context(profile);return stores.care_daily_records.filter(r=>r.elderly_profile_id===profile && r.record_date===day && !r.archived_at && (recordGroups[group].categories as readonly string[]).includes(String(r.category))).map(normalize).sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(offset,offset+20);},
    saveRecord:async (profile,input,id,version)=>{
      const c=write(profile); const problem=validateDailyCare(input); if(problem)throw new Error(problem);
      const old=stores.care_daily_records.find(r=>r.id===id);
      if(old && (old.elderly_profile_id!==profile || !version || Number(old.version || 1)!==version || (old.created_by || user)!==user && !c.can_manage)) throw new Error("紀錄已變更或無法編輯，請重新讀取。");
      if(!old && version)throw new Error("找不到紀錄。");
      if(input.event_time && taipeiDay(new Date(input.event_time))!==input.record_date)throw new Error("紀錄時間與日期不一致。");
      const before=old ? structuredClone(normalize(old)) : null;
      const row={...(old||{}),...input,id,elderly_profile_id:profile,user_id:user,created_by:old?.created_by||user,created_at:old?.created_at||current(),updated_at:current(),version:Number(old?.version||0)+1};
      stores.care_record_history.push({id:crypto.randomUUID(),record_id:id,elderly_profile_id:profile,actor_user_id:user,action:old?"UPDATE":"INSERT",occurred_at:current(),before_data:before,after_data:structuredClone(row)});
      if(old)Object.assign(old,row);else stores.care_daily_records.push(row); persist();return normalize(row);
    },
    history:async id=>{const row=stores.care_daily_records.find(r=>r.id===id);if(!row)throw new Error("找不到紀錄。");const c=context(String(row.elderly_profile_id));if(!c.can_manage && (row.created_by||user)!==user)throw new Error("無權查看修改歷史。");return structuredClone(stores.care_record_history.filter(r=>r.record_id===id).slice(-50).reverse()) as never;},
    measurements:async(profile,metric)=>{context(profile);return structuredClone(stores.care_health_measurements.filter(r=>r.elderly_profile_id===profile && r.measurement_type===metric)) as Measurement[];},
    saveMeasurement:async(profile,input,id)=>{write(profile);const problem=validateMeasurement(input);if(problem)throw new Error(problem);if(assessPreview(input).reference==="OUT_OF_REFERENCE"&&!input.confirmed)throw new Error("請先確認量測數值。");if(stores.care_health_measurements.some(r=>r.id===id))throw new Error("量測已儲存，請重新讀取。");const row={measurement_type:input.measurement_type,value:input.value,unit:input.unit,measured_at:input.measured_at,details:healthDetails(input,true),id,elderly_profile_id:profile,created_by:user,created_at:current(),updated_at:current()};stores.care_health_measurements.push(row);persist();return row;},
    members:async profile=>{if(!context(profile).can_manage)throw new Error("只有管理者可以查看成員管理。");return structuredClone(stores.care_space_members.filter(m=>m.elderly_profile_id===profile)) as SpaceMember[];},
    invite:async(profile,target,role)=>{write(profile,true);if(!/^[0-9a-f-]{36}$/i.test(target))throw new Error("請輸入有效的展示使用者 UUID。");if(stores.care_space_members.some(m=>m.elderly_profile_id===profile && m.user_id===target && m.status!=="revoked"))throw new Error("此成員已存在或已受邀。");stores.care_space_members.push({id:crypto.randomUUID(),family_id:profile,elderly_profile_id:profile,user_id:target,role,status:"invited",name:"新受邀者（展示）",assigned:false});persist();},
    changeMember:async(profile,id,action,role,allowed)=>{
      write(profile,true);const row=stores.care_space_members.find(m=>m.elderly_profile_id===profile && m.id===id);if(!row)throw new Error("找不到可管理的成員。");
      const admins=stores.care_space_members.filter(m=>m.elderly_profile_id===profile && m.role==="admin" && m.status==="active").length;
      if(row.role==="admin" && row.status==="active" && admins<=1 && (action==="revoke" || action==="role" && role!=="admin"))throw new Error("至少需要保留一位管理者。");
      if(action==="role"){if(row.status!=="active" || !role)throw new Error("只有有效成員可以變更角色。");row.role=role;row.assigned=role==="admin";}
      if(action==="revoke"){row.status="revoked";row.assigned=false;}
      if(action==="grant"){if(row.status!=="active" || row.role==="admin")throw new Error("請先等待邀請被接受。");row.assigned=Boolean(allowed);}
      persist();
    },
  };
}
