import { authenticateRequest } from '../auth.ts';
import { jsonError, noStoreJson } from '../http.ts';
import { CareApiError, body, boolean, choice, date, elderInput, invalid, keys, page, recordInput, text, uuid, version } from './validation.ts';
import { metrics, recordGroups, shiftDay, taipeiDay, validateMeasurement, type MeasurementInput, type RecordGroup } from '../../app/care/part2Model.ts';
import { healthDetails } from '../../app/care/healthMetrics.ts';
import { schedulePayload, validateSchedule, type ScheduleInput } from '../../app/care/scheduleModel.ts';
import { validCareDate } from '../../app/care/arrangements.ts';

export type CareResource = 'families'|'family-members'|'elders'|'elder-access'|'care-records'|'health-measurements'|'space-members'|'record-history'|'care-reminders'|'care-arrangements';
type Dependencies = { authenticate?: typeof authenticateRequest; fetch?: typeof fetch };
type Params = Record<string,string|number>;

/** Uses the caller's verified JWT + publishable key. Never a service-role/admin client. */
function userDataApi(accessToken: string, send: typeof fetch) {
  const url=(process.env.SUPABASE_URL || '').replace(/\/$/,'');
  const key=process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '';
  if (!url || !key) throw new CareApiError(503,'DATABASE_UNAVAILABLE','資料服務尚未設定。');
  return async (resource: string, method='GET', params: Params={}, data?: unknown) => {
    const endpoint=new URL(`${url}/rest/v1/${resource}`);
    for (const [name,value] of Object.entries(params)) endpoint.searchParams.set(name,String(value));
    let response: Response;
    try {
      response=await send(endpoint,{method,headers:{apikey:key,Authorization:`Bearer ${accessToken}`,
        'Content-Type':'application/json',Prefer:'return=representation'},
        body: data===undefined ? undefined : JSON.stringify(data),cache:'no-store',signal:AbortSignal.timeout(10000)});
    } catch { throw new CareApiError(502,'DATABASE_UNAVAILABLE','暫時無法連線，請稍後重試。'); }
    let result: unknown;
    try { const raw=await response.text(); result=raw ? JSON.parse(raw) : null; }
    catch { throw new CareApiError(502,'DATABASE_UNAVAILABLE','資料服務回應異常。'); }
    if (!response.ok) {
      const code=result && typeof result==='object' && 'code' in result ? String(result.code) : '';
      // Do not return provider detail/hint, SQL, tokens, health content or user identifiers.
      if (response.status===401) throw new CareApiError(401,'AUTH_INVALID','請重新登入。');
      if (code==='42501' || response.status===403) throw new CareApiError(403,'NOT_PERMITTED','無法執行此操作。');
      if (['23505','40001','40P01'].includes(code)) throw new CareApiError(409,'CONFLICT','資料已變更或重複，請重新載入。');
      if (['23514','23503','23502','22P02','22007','22008'].includes(code)) throw invalid();
      if (['PGRST202','PGRST204','PGRST205','42P01','42703'].includes(code)) throw new CareApiError(503,'SCHEMA_NOT_READY','資料庫更新尚未完成，請聯絡管理者。');
      throw new CareApiError(502,'DATABASE_UNAVAILABLE','資料服務暫時無法處理此操作。');
    }
    return result;
  };
}
function one(value: unknown, conflict=false) {
  if (!Array.isArray(value)) throw new CareApiError(502,'DATABASE_UNAVAILABLE','資料服務回應異常。');
  if (!value.length) throw new CareApiError(conflict ? 409 : 404,conflict ? 'CONFLICT_OR_UNAVAILABLE' : 'NOT_FOUND',conflict ? '紀錄已變更或無法存取，請重新載入。' : '找不到可存取的資料。');
  return value[0];
}

export async function handleCareRequest(request: Request, resource: CareResource, dependencies: Dependencies={}) {
  try {
    const authentication=await (dependencies.authenticate || authenticateRequest)(request);
    if ('response' in authentication) return authentication.response;
    const db=userDataApi(authentication.accessToken,dependencies.fetch || fetch);
    const url=new URL(request.url);
    const method=request.method;
    const allowed: Record<CareResource,string[]>={families:['GET','POST'],'family-members':['GET','POST','PATCH'],elders:['GET','POST','PATCH'],'elder-access':['GET','POST'],'care-records':['GET','POST','PATCH','DELETE'],'health-measurements':['GET','POST'],'space-members':['GET','POST','PATCH'],'record-history':['GET'],'care-reminders':['GET'],'care-arrangements':['GET','POST','PATCH']};
    if (!allowed[resource].includes(method)) return Response.json({error:{code:'METHOD_NOT_ALLOWED',message:'不支援此操作。'}},{status:405,headers:{Allow:allowed[resource].join(', '),'Cache-Control':'no-store'}});
    if (method!=='GET' && url.search) throw invalid();
    const input=method==='GET' ? null : await body(request);
    const call=(name: string, payload: unknown) => db(`rpc/${name}`,'POST',{},payload);
    if(resource==='care-arrangements'){
      if(method==='GET'){
        const paging=page(url,['view','elderly_profile_id','from','until','limit','offset']),id=uuid(url.searchParams.get('elderly_profile_id')),view=url.searchParams.get('view');
        if(view==='assignees'){if(url.searchParams.has('from')||url.searchParams.has('until'))throw invalid();return noStoreJson({data:await call('list_care_schedule_assignees',{p_elder_id:id})});}
        if(view==='reports'){
          const from=url.searchParams.get('from')||'',until=url.searchParams.get('until')||'';
          if(!validCareDate(from)||!validCareDate(until)||until<from||(Date.parse(until)-Date.parse(from))/86400000>41)throw invalid();
          return noStoreJson({data:await call('list_care_schedule_reports',{p_elder_id:id,p_from:from,p_until:until,p_limit:paging.limit,p_offset:paging.offset})});
        }
        if(view!==null||url.searchParams.has('from')||url.searchParams.has('until'))throw invalid();
        return noStoreJson({data:await call('list_care_schedules',{p_elder_id:id,p_limit:paging.limit,p_offset:paging.offset})});
      }
      if(input!.action==='report'){
        if(method!=='POST')throw invalid();
        keys(input!,['action','id','elderly_profile_id','arrangement_id','scheduled_date','status','notes','expected_version']);
        return noStoreJson({data:await call('save_care_schedule_report',{p_elder_id:uuid(input!.elderly_profile_id),p_arrangement_id:uuid(input!.arrangement_id),p_day:date(input!.scheduled_date),p_id:uuid(input!.id),p_status:choice(input!.status,['completed','not_done','pending_later']),p_notes:text(input!.notes,2000),p_expected_version:input!.expected_version===undefined?null:version(input!.expected_version)})});
      }
      keys(input!,['id','elderly_profile_id','rule','expected_version','is_active']);
      const rule=input!.rule as ScheduleInput;
      if(!rule||typeof rule!=='object'||Array.isArray(rule))throw invalid();
      keys(rule as unknown as Record<string,unknown>,['title','description','category','scheduled_time','recurrence_type','recurrence_days','scheduled_date','effective_from','effective_until','requires_confirmation','schedule_type','end_time','time_zone','details','reminder_settings','assigned_members']);
      try{if(validateSchedule(rule))throw invalid();}catch{throw invalid();}
      if(method==='POST'&&input!.expected_version!==undefined)throw invalid();
      return noStoreJson({data:await call('save_care_schedule',{p_elder_id:uuid(input!.elderly_profile_id),p_id:uuid(input!.id),p_rule:schedulePayload(rule),p_expected_version:method==='PATCH'?version(input!.expected_version):null,p_active:input!.is_active===undefined?true:boolean(input!.is_active)})},method==='POST'?201:200);
    }
    if(resource==='care-reminders'){
      const paging=page(url,['elderly_profile_id','limit','offset']);
      return noStoreJson({data:await call('list_authorized_care_reminders',{p_elder_id:uuid(url.searchParams.get('elderly_profile_id')),p_limit:paging.limit,p_offset:paging.offset})});
    }

    if (resource==='space-members') {
      if (method==='GET') {
        page(url,['elderly_profile_id','context']);
        const id=uuid(url.searchParams.get('elderly_profile_id')), context=url.searchParams.get('context');
        if (context!==null && context!=='true') throw invalid();
        return noStoreJson({data:await call(context ? 'care_space_context' : 'list_care_space_members',{p_elder_id:id})});
      }
      if (method==='POST') {
        keys(input!,['elderly_profile_id','user_id','role']);
        await call('invite_care_space_member',{p_elder_id:uuid(input!.elderly_profile_id),p_user_id:uuid(input!.user_id),p_role:choice(input!.role,['admin','caregiver'])});
      } else {
        keys(input!,['elderly_profile_id','id','action','role','allowed']);
        const action=choice(input!.action,['role','revoke','grant']);
        if ((action!=='role' && input!.role!==undefined) || (action!=='grant' && input!.allowed!==undefined)) throw invalid();
        await call('update_care_space_member',{p_elder_id:uuid(input!.elderly_profile_id),p_member_id:uuid(input!.id),p_action:action,
          p_role:action==='role' ? choice(input!.role,['admin','caregiver']) : null,p_allowed:action==='grant' ? boolean(input!.allowed) : null});
      }
      return noStoreJson({data:{saved:true}});
    }
    if (resource==='record-history') {
      page(url,['id']);
      return noStoreJson({data:await call('list_care_record_history',{p_record_id:uuid(url.searchParams.get('id'))})});
    }
    if (resource==='health-measurements') {
      if (method==='GET') {
        const paging=page(url,['elderly_profile_id','measurement_type','offset','limit']);
        const kind=choice(url.searchParams.get('measurement_type'),Object.keys(metrics));
        return noStoreJson({data:await db('care_health_measurements','GET',{select:'id,elderly_profile_id,measurement_type,value,unit,measured_at,created_by,created_at,updated_at,details',elderly_profile_id:`eq.${uuid(url.searchParams.get('elderly_profile_id'))}`,measurement_type:`eq.${kind}`,measured_at:`gte.${shiftDay(taipeiDay(),-6)}T00:00:00+08:00`,archived_at:'is.null',order:'measured_at.desc,id.desc',...paging})});
      }
      keys(input!,['id','elderly_profile_id','measurement_type','value','unit','measured_at','quality','context','device_note','original','confirmed']);
      const measurement={measurement_type:choice(input!.measurement_type,Object.keys(metrics)),value:input!.value,unit:text(input!.unit,12,true),measured_at:text(input!.measured_at,40,true),
        ...(input!.quality!==undefined?{quality:choice(input!.quality,['VALID','UNVERIFIED','FAILED'])}:{}),
        ...(input!.context!==undefined?{context:text(input!.context,40,true)}:{}),
        ...(input!.device_note!==undefined?{device_note:text(input!.device_note,300)}:{}),
        ...(input!.original!==undefined?{original:input!.original}:{}),
        ...(input!.confirmed!==undefined?{confirmed:boolean(input!.confirmed)}:{})} as MeasurementInput;
      const problem=validateMeasurement(measurement);
      if(problem)throw new CareApiError(400,'INVALID_MEASUREMENT',problem);
      const {measurement_type,value,unit,measured_at}=measurement;
      return noStoreJson({data:one(await db('care_health_measurements','POST',{select:'*'},{measurement_type,value,unit,measured_at,details:healthDetails(measurement),id:uuid(input!.id),elderly_profile_id:uuid(input!.elderly_profile_id)}))},201);
    }

    if (resource==='families') {
      if (method==='GET') {
        const paging=page(url,['limit','offset']);
        return noStoreJson({data:await db('care_families','GET',{select:'id,name,created_by,created_at,updated_at',order:'created_at.asc,id.asc',...paging})});
      }
      keys(input!,['name']);
      return noStoreJson({data:await call('create_care_family',{p_name:text(input!.name,80,true).trim()})},201);
    }
    if (resource==='family-members') {
      if (method==='GET') {
        const paging=page(url,['family_id','limit','offset']);
        const family=url.searchParams.get('family_id');
        return noStoreJson({data:await db('care_family_members','GET',{select:'id,family_id,user_id,role,status,created_at,updated_at',...(family ? {family_id:`eq.${uuid(family)}`} : {}),order:'created_at.asc,id.asc',...paging})});
      }
      if (method==='POST') {
        keys(input!,['family_id','user_id','role']);
        return noStoreJson({data:await call('invite_care_family_member',{p_family_id:uuid(input!.family_id),p_user_id:uuid(input!.user_id),p_role:choice(input!.role,['admin','member','caregiver'])})},201);
      }
      keys(input!,['id','action']); const id=uuid(input!.id);
      const action=choice(input!.action,['accept','decline','revoke']);
      return noStoreJson({data:await call(action==='revoke' ? 'revoke_care_family_member' : 'respond_care_invitation',action==='revoke' ? {p_member_id:id} : {p_member_id:id,p_accept:action==='accept'})});
    }
    if (resource==='elder-access') {
      if (method==='GET') {
        const paging=page(url,['elderly_profile_id','limit','offset']);
        const id=uuid(url.searchParams.get('elderly_profile_id'));
        const params={elderly_profile_id:`eq.${id}`,order:'id.asc',...paging};
        return noStoreJson({data:{members:await db('elder_family_access','GET',{...params,select:'id,elderly_profile_id,member_id,user_id,granted_at,revoked_at'}),caregivers:await db('elder_caregivers','GET',{...params,select:'id,elderly_profile_id,member_id,caregiver_user_id,assigned_at,revoked_at'})}});
      }
      keys(input!,['elderly_profile_id','member_id','allowed']);
      await call('set_care_elder_access',{p_elder_id:uuid(input!.elderly_profile_id),p_member_id:uuid(input!.member_id),p_allowed:boolean(input!.allowed)});
      return noStoreJson({data:{saved:true}});
    }
    if (resource==='elders') {
      if (method==='GET') {
        const paging=page(url,['id','family_id','limit','offset']);
        const id=url.searchParams.get('id'),family=url.searchParams.get('family_id');
        const data=await call('list_care_elders',{p_elder_id:id ? uuid(id) : null,p_family_id:family ? uuid(family) : null,p_limit:paging.limit,p_offset:paging.offset});
        return noStoreJson({data:id ? one(data) : data});
      }
      const payload=elderInput(input!,method==='PATCH');
      const params={select:'id,family_id,name,birth_date,gender,care_notes,created_at,updated_at',...(method==='PATCH' ? {id:`eq.${uuid(input!.id)}`} : {})};
      const data=await db('elderly_profiles',method==='POST' ? 'POST' : 'PATCH',params,method==='POST' ? {...payload,user_id:authentication.user.id} : payload);
      return noStoreJson({data:one(data)},method==='POST' ? 201 : 200);
    }
    if (method==='GET') {
      const paging=page(url,['elderly_profile_id','limit','offset','date','group']);
      const day=url.searchParams.get('date'), group=url.searchParams.get('group');
      if (group) choice(group,Object.keys(recordGroups));
      return noStoreJson({data:await db('care_daily_records','GET',{select:'id,elderly_profile_id,created_by,record_date,event_time,category,notes,structured_data,source,version,created_at,updated_at',elderly_profile_id:`eq.${uuid(url.searchParams.get('elderly_profile_id'))}`,archived_at:'is.null',...(day ? {record_date:`eq.${date(day)}`} : {}),...(group ? {category:`in.(${recordGroups[group as RecordGroup].categories.join(',')})`} : {}),order:'record_date.desc,created_at.desc,id.desc',...paging})});
    }
    if (method==='POST') return noStoreJson({data:one(await db('care_daily_records','POST',{select:'*'},recordInput(input!)))},201);
    if (method==='DELETE') keys(input!,['id','expected_version']);
    const payload=method==='DELETE' ? {archived_at:new Date().toISOString()} : recordInput(input!,true);
    const params={select:'*',id:`eq.${uuid(input!.id)}`,version:`eq.${version(input!.expected_version)}`,archived_at:'is.null'};
    return noStoreJson({data:one(await db('care_daily_records','PATCH',params,payload),true)});
  } catch (error) {
    if (error instanceof CareApiError) return jsonError(error.code,error.message,error.status);
    return jsonError('INTERNAL_ERROR','暫時無法完成，請稍後再試。',500);
  }
}
