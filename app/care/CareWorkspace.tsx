"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CareCard, CareDialog, CareEmpty } from "./components";
import { careCopy } from "./copy";
import { detailsReady, profileAge, type ElderlyProfile } from "./profiles";
import { CareInstructionsCard } from "./CareInstructions";

import { CareSchedulePage } from "./CareSchedulePage";
import type { ScheduleFilter } from "./scheduleModel";
import { ChevronDown, Search } from "lucide-react";
import { AppearanceSettings, ThemeToggle } from "./Appearance";
import { careHref, readCareRoute, writeCareRoute, type CalendarRange, type CareView } from "./careRoute";
import { scheduleOwner } from "./careOwnership";
import { WorkspaceSearch } from "./WorkspaceSearch";
import { ElderProfileCard, ElderProfileManager, ProfileCompletionCard } from "./ProfileManagement";
import { ElderCreationWizard } from "./ElderCreationWizard";
import type { AccountContact, ProfileCreationInput } from "./creation";
import { CareSpaceHeader, SpaceActions, CareSpaceSelection } from "./CareSpaceSelection";
import { activeCareSpaces, resolveCareView, selectedCareSpace } from "./careSpaces";
import { AppIcon, AppLogo, AppNavigation, RecipientMark, type AppNavId } from "./AppDesign";
import { type DemoSpace } from "./designModel";
import { apiCareService, type CareAppService } from "./part2Service";
import { QuickAddSheet } from "./QuickAddSheet";
import { CareRecordsPage } from "./CareRecordsPage";
import { HealthDataPage } from "./HealthDataPage";

import type { VoiceDraft } from "./VoiceDraftReview";
import { PortraitSettings, saveSpacePhoto } from "./SpacePortrait";
import { EntryBrand } from "./CareLoginScreen";
import { JoinSpacePage, MemberManagement } from "./SpaceSettingsPage";
import { taipeiDay, type Metric, type RecordGroup, type SpaceContext } from "./part2Model";
import { CareGuide, HelpCenter, HelpHint } from "./CareGuide";
import { FamilyDay } from "./FamilyDay";
import { AccountNavigation, DesktopNavigation } from "./DesktopNavigation";
import { InstallGuide } from "../pwa/InstallGuide";

type Tab = CareView;
type RecentVisit = { id: string; summary: string; questions: string[]; tasks: unknown[]; created_at: string };
type Props = {
  supabase: SupabaseClient | null; userId: string | null; email: string;
  locale: "zh" | "nan" | "hak"; largeText: boolean; busy: boolean;
  controls: ReactNode; children: ReactNode; accountContact?: AccountContact;
  demoSpaces?: DemoSpace[];
  appService?: CareAppService;
  nativePreview?: boolean;
};

export function CareWorkspace({ supabase, userId, email, locale, largeText, busy, controls, children, accountContact = { name: "", phone: "" }, demoSpaces = [], appService, nativePreview=false }: Props) {
  const t = careCopy[locale];
  const service=useMemo(()=>appService||apiCareService(supabase),[appService,supabase]);
  const [view, setTab] = useState<Tab>("spaces");
  const [profiles, setProfiles] = useState<ElderlyProfile[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [visits, setVisits] = useState<RecentVisit[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "setup" | "error">("loading");
  const [visitError, setVisitError] = useState(false);
  const [reload, setReload] = useState(0);
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<"new" | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<ElderlyProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const createInFlight = useRef(false);
  const [formError, setFormError] = useState("");
  const [completionSaving, setCompletionSaving] = useState(false);
  const [completionError, setCompletionError] = useState("");
  const [focusTeam,setFocusTeam]=useState(false);
  const [focusNotes, setFocusNotes] = useState(false);
  const [infoDialog, setInfoDialog] = useState<"help" | "add" | null>(null);
  const [searchOpen,setSearchOpen]=useState(false);
  const [verifiedIds,setVerifiedIds]=useState<string[]>([]),[contexts,setContexts]=useState<Record<string,SpaceContext>>({}),[context,setContext]=useState<SpaceContext|null>(null),[contextError,setContextError]=useState(""),[permissionReload,setPermissionReload]=useState(0),[healthMetric,setHealthMetric]=useState<Metric>("blood_pressure");
  const [verifiedUser,setVerifiedUser]=useState<string|null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!supabase || !userId) { if (!cancelled) setState("setup"); return; }
      const [profileResult, visitResult, shared] = await Promise.all([
        supabase.from("elderly_profiles").select("*").eq("user_id", userId).order("created_at", { ascending: true }),
        supabase.from("care_visits").select("id,summary,questions,tasks,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(5),
        service.profiles ? service.profiles().catch(()=>null) : Promise.resolve(null),
      ]);
      if (cancelled) return;
      setVisits(visitResult.error ? [] : visitResult.data || []);
      setVisitError(Boolean(visitResult.error));
      if (profileResult.error && !shared) {
        setProfiles([]);
        setSelectedId("");
        setState(["PGRST205", "42P01"].includes(profileResult.error.code) ? "setup" : "error");
      } else {
        const own=(profileResult.data || []) as ElderlyProfile[];
        const ids=shared?.map(p=>p.id)||[];
        // Successful API projections are the only way non-owner cards enter this list.
        const loaded = shared ? [...shared.map(p=>({...p,...own.find(o=>o.id===p.id)})),...own.filter(p=>!ids.includes(p.id))] : own;
        setVerifiedIds(ids);
        setVerifiedUser(userId);
        setProfiles(loaded);
        setSelectedId((current) => selectedCareSpace(loaded, userId, current, ids)?.id || "");
        setState("ready");
        const grants=await Promise.all(loaded.filter(p=>!p.archived_at).map(async p=>{try{return await service.context(p.id);}catch{return null;}}));
        if(!cancelled)setContexts(Object.fromEntries(grants.filter((c):c is SpaceContext=>Boolean(c&&c.user_id===userId)).map(c=>[c.elderly_profile_id,c])));
      }
    }
    load().catch(() => { if (!cancelled) { setState("error"); setVisitError(true); } });
    return () => { cancelled = true; };
  }, [supabase, userId, reload, service]);

  useEffect(()=>{let cancelled=false;setContext(old=>old?.elderly_profile_id===selectedId&&old.user_id===userId?old:null);setContextError("");if(!selectedId)return;void service.context(selectedId).then(c=>{if(!cancelled&&c.elderly_profile_id===selectedId&&c.user_id===userId){setContext(c);setContexts(old=>({...old,[selectedId]:c}));}}).catch(err=>{if(!cancelled){setContext(null);setContextError(err instanceof Error?err.message:"無法驗證空間權限。");if([401,403,404].includes(Number(err?.status))){setContexts(old=>{const next={...old};delete next[selectedId];return next;});setProfiles(old=>old.filter(p=>p.id!==selectedId));setSelectedId("");setTab("spaces");setNotice("此空間的存取權限已失效，請重新登入或聯絡管理者。");}}});return()=>{cancelled=true;};},[service,selectedId,userId,permissionReload]);
  useEffect(()=>{const check=()=>{if(document.visibilityState==="visible")setPermissionReload(x=>x+1);};window.addEventListener("focus",check);document.addEventListener("visibilitychange",check);return()=>{window.removeEventListener("focus",check);document.removeEventListener("visibilitychange",check);};},[]);

  const sessionIds=verifiedUser===userId?verifiedIds:[];
  const active = activeCareSpaces(profiles, userId, sessionIds);
  const archived = profiles.filter(p => p.user_id === userId && p.archived_at);
  const selected = selectedCareSpace(profiles, userId, selectedId, sessionIds);
  const permission=context?.elderly_profile_id===selected?.id&&context?.user_id===userId?context:null;
  const canManage=Boolean(permission?.can_manage);
  const tab = resolveCareView(view, Boolean(selected)) as Tab;
  const formatDate = (date: string) => new Date(date).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const openEditor = async (profile: ElderlyProfile | "new", notes = false, team = false) => {
    setFocusTeam(team);
    setFocusNotes(notes);
    setFormError("");
    if (profile === "new") setEditor("new");
    else {
      try {const grant=await service.context(profile.id);if(!grant.can_manage)throw new Error("只有管理者可以編輯照護對象資料。");
        if(service.mode==="live"&&supabase){const result=await supabase.from("elderly_profiles").select("*").eq("id",profile.id).single();if(result.error||!result.data)throw new Error("無法讀取完整資料，未開啟編輯表單。");setProfiles(old=>old.map(p=>p.id===profile.id?result.data:p));}
        setContext(grant);navigate("profile",profile.id); if (!notes&&!team) window.scrollTo({ top: 0 });
      }catch(err){setNotice(err instanceof Error?err.message:"無法開啟管理資料。");}
    }
  };
  const [scheduleStartDay,setScheduleStartDay] = useState<string>();
  const [scheduleTarget,setScheduleTarget] = useState<string>();
  const [scheduleFilter,setScheduleFilter] = useState<ScheduleFilter>("all");
  const [scheduleRange,setScheduleRange]=useState<CalendarRange>("month");
  const [scheduleEpoch,setScheduleEpoch]=useState(0);
  const [initialRecordGroup,setInitialRecordGroup]=useState<RecordGroup|null>(null);
  const [recordDay,setRecordDay]=useState<string>();
  const [recordItem,setRecordItem]=useState<string>();
  const [noteRevision,setNoteRevision]=useState(0);
  const [measurementRevision,setMeasurementRevision]=useState(0);
  const [recordEpoch,setRecordEpoch]=useState(0);
  const [voiceDraft,setVoiceDraft]=useState<{profile:string;user:string|null;items:VoiceDraft[]} | null>(null);
  const currentDrafts=voiceDraft&&voiceDraft.user===userId&&voiceDraft.profile===selected?.id?voiceDraft.items:[];
  function updateDrafts(items:VoiceDraft[]){
    if(selected&&permission?.can_contribute)setVoiceDraft(items.length?{user:userId,profile:selected.id,items}:null);
  }
  const [routeError,setRouteError]=useState("");
  const drafts=useRef(new Set<HTMLFormElement>());
  const hasDraft=useCallback(()=>Array.from(drafts.current).some(form=>form.isConnected),[]);
  const mayLeave=useCallback(()=>{
    if(hasDraft()&&!window.confirm("還有未儲存的內容，確定要離開嗎？"))return false;
    drafts.current.clear();
    return true;
  },[hasDraft]);
  useEffect(()=>{
    const warn=(event:BeforeUnloadEvent)=>{if(hasDraft()){event.preventDefault();event.returnValue=true;}};
    window.addEventListener("beforeunload",warn);
    return()=>window.removeEventListener("beforeunload",warn);
  },[hasDraft]);
  const appliedHash=useRef("");
  type SpacePage = "list" | "options" | "create" | "care" | "join";
  const [spacePage,setSpacePage]=useState<SpacePage>("list");
  const addingSpace=spacePage!=="list";
  const creating=spacePage==="create" || spacePage==="care";
  const [keepDraft,setKeepDraft]=useState(false);
  const [spaceFade,setSpaceFade]=useState<"out"|"in"|null>(null);
  const spaceHeading=useRef<HTMLHeadingElement>(null);
  const focusSpaceHeading=useRef(false);
  const nextPage=useRef<SpacePage>("list");
  function showSpacePage(page:SpacePage) {
    focusSpaceHeading.current=true;
    setSpacePage(page);
    if(page==="create") setKeepDraft(true);
    if(page==="list") setKeepDraft(false);
    setFormError("");
    window.scrollTo(0,0);
  }
  function toggleSpaceOptions(){switchPage(addingSpace?"list":"options");}
  function switchPage(page:SpacePage) {
    if(spaceFade==="out" || saving || busy) return;
    if(tab!=="spaces") {
      if (!mayLeave()) return;
      setSelectedId(""); setContext(null); setTab("spaces"); setInfoDialog(null);
    }
    const hash=page==="list"?"#/spaces":"#/spaces?setup="+page;
    if (!location.hash) window.history.replaceState(null,"","#/spaces");
    window.history.pushState(null,"",hash);
    appliedHash.current=hash;
    nextPage.current=page;
    if (tab!=="spaces" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      showSpacePage(page);
      setSpaceFade(null);
    } else setSpaceFade("out");
  }

  useEffect(()=>{
    if (!spaceFade || tab!=="spaces") return;
    const heading=spaceHeading.current;
    if (!heading) return;
    const finish=()=>{
      if (spaceFade==="out") {
        showSpacePage(nextPage.current);
        setSpaceFade("in");
      } else {
        setSpaceFade(null);
      }
    };
    const panel=heading.closest(".anx-workspaces-heading");
    const onEnd=(event:Event)=>{
      if(event.target===panel && (event as AnimationEvent).animationName==="space-"+spaceFade) finish();
    };
    panel?.addEventListener("animationend",onEnd);
    // Keep navigation usable if the system suppresses animations mid-transition.
    const timer=window.setTimeout(finish,800);
    return ()=>{
      window.clearTimeout(timer);
      panel?.removeEventListener("animationend",onEnd);
    };
  },[spaceFade,tab]);
  useLayoutEffect(()=>{
    if(tab==="spaces"&&focusSpaceHeading.current){
      focusSpaceHeading.current=false;
      spaceHeading.current?.focus({preventScroll:true});
    }
  },[tab,spacePage]);
  useEffect(()=>{
    if(state!=="ready"||verifiedUser!==userId)return;
    function applyHash(event?:HashChangeEvent){
      const hash=window.location.hash;
      if(!event&&appliedHash.current===hash)return;
      if(event&&!mayLeave()){window.history.replaceState(null,"",event.oldURL);return;}
      appliedHash.current=hash;
      const route=readCareRoute(hash);
      if(!route)return;
      const setup=route.view==="spaces" && new URLSearchParams(hash.split("?")[1]).get("setup");
      setSpaceFade(null);
      if(setup==="care" && keepDraft) showSpacePage("care");
      else if(setup==="create" || setup==="care") showSpacePage("create");
      else if(setup==="join" || setup==="options") showSpacePage(setup);
      else {setSpacePage("list");setKeepDraft(false);}
      const scope=route.space&&selectedCareSpace(profiles,userId,route.space,verifiedIds);
      setSearchOpen(false);setInfoDialog(null);setNotice("");setRouteError("");
      if(route.space&&!scope){
        setContext(null);setContextError("");
        setSelectedId("");setTab("spaces");setRouteError("無法開啟這個照護空間，請選擇你有權限的照護對象。");return;
      }
      const incomingId=scope&&route.view!=="spaces"?scope.id:"";
      setContext(previous=>previous?.elderly_profile_id===incomingId?previous:null);
      setContextError("");
      setSelectedId(incomingId);
      setTab(route.view==="voice"?"records":route.view==="assistant"?"settings":route.view);
      setHealthMetric(route.metric||"blood_pressure");
      setInitialRecordGroup(route.group||null);setRecordDay(route.date);setRecordItem(route.item);setRecordEpoch(x=>x+1);
      setScheduleStartDay(route.date);setScheduleTarget(route.item?`${route.item}:${route.date||taipeiDay()}`:undefined);
      setScheduleFilter(route.item?"all":route.filter||"all");setScheduleRange(route.range||"month");setScheduleEpoch(x=>x+1);
      if(!route.item)window.scrollTo(0,0);
    }
    applyHash();
    window.addEventListener("hashchange",applyHash);
    return()=>window.removeEventListener("hashchange",applyHash);
  },[state,userId,verifiedUser,profiles,verifiedIds,mayLeave,keepDraft]);
  const navigate = (next: Tab, space = selected?.id) => {
    if (busy||!mayLeave()) return;
    setSpaceFade(null);setSpacePage("list");setKeepDraft(false);
    if(next==="spaces")setSelectedId("");
    else if(space)setSelectedId(space);
    const route={view:next,space:next==="spaces"?undefined:space};
    writeCareRoute(route);appliedHash.current=careHref(route);
    setScheduleStartDay(undefined);setScheduleTarget(undefined);setScheduleFilter("all");setScheduleRange("month");setScheduleEpoch(x=>x+1);
    setInitialRecordGroup(null);setRecordDay(undefined);setRecordItem(undefined);setRecordEpoch(x=>x+1);
    setHealthMetric("blood_pressure");
    if (next === "home" && tab === "assistant") setReload(n => n + 1);
    setTab(next);
    setNotice("");setRouteError("");setInfoDialog(null);
    window.scrollTo(0,0);
  };
  const openDesktopTab=(id:string)=>{
    if(id==="add"){navigatePrimary("add");return;}
    if(id==="help"){setInfoDialog("help");return;}
    if(id==="spaces"){openSpaceChooser();return;}
    navigate(id as Tab);
  };
  const returnToMainPage = () => {
    if (busy) return;
    if (!mayLeave()) return;
    // The brand returns to the account-level home, not the previous care space.
    setSelectedId("");
    setContext(null);
    setContextError("");
    setCompletionError("");
    setFocusNotes(false);
    setHealthMetric("blood_pressure");
    navigate("spaces");
  };
  const openSpaceChooser = () => {
    if (busy) return;
    if(tab==="spaces"&&addingSpace){switchPage("list");return;}
    if (tab==="spaces"){spaceHeading.current?.focus();return;}
    focusSpaceHeading.current=true;
    returnToMainPage();
  };
  async function saveProfile(input: ProfileCreationInput, photo?:string) {
    if (!supabase || !userId || (!editor && !creating) || saving || createInFlight.current) return;
    createInFlight.current = true;
    setSaving(true);
    setFormError("");
    try {
      const result = await supabase.from("elderly_profiles").insert({ ...input, user_id: userId }).select().single();
      if (result.error && ["PGRST204", "42703"].includes(result.error.code)) {
        setFormError("目前無法新增空間，內容仍保留，請稍後再試。");
        return;
      }
      if (result.error?.code==="23514" && result.error.message.includes("creator_relationship")) {
        setFormError("此版本的資料庫尚未開放自訂關係。請先將「與照護對象的關係」留白，其餘資料會保留。");
        return;
      }
      if (result.error || !result.data) throw new Error("SAVE_FAILED");
      const profile = result.data as ElderlyProfile;
      setProfiles(current => [...current, profile]);
      setSelectedId(profile.id);
      setEditor(null);
      navigate("home",profile.id);
      try {
        if(photo) saveSpacePhoto(userId,profile.id,photo);
        setNotice("已成功建立照護對象檔案！");
      } catch {setNotice("空間已建立，頭像未能儲存，請至設定重新上傳。");}
    } catch { setFormError("資料沒有儲存成功，填寫內容仍保留，請稍後再試。"); }
    finally { createInFlight.current = false; setSaving(false); }
  }

  async function dismissCompletion() {
    if (!supabase || !userId || !selected || completionSaving) return;
    setCompletionSaving(true); setCompletionError("");
    try {
      const result = await supabase.from("elderly_profiles").update({ completion_dismissed: true }).eq("id", selected.id).eq("user_id", userId).select().single();
      if (result.error || !result.data) throw new Error("SAVE_FAILED");
      const saved = result.data as ElderlyProfile;
      setProfiles(current => current.map(p => p.id === saved.id ? saved : p));
    } catch { setCompletionError("無法關閉提醒，請稍後再試。"); }
    finally { setCompletionSaving(false); }
  }

  async function setArchived(profile: ElderlyProfile, shouldArchive: boolean) {
    if (!supabase || !userId || saving) return;
    setSaving(true);
    setFormError("");
    try {
      const grant=await service.context(profile.id);
      if(!grant.can_manage)throw new Error("NOT_PERMITTED");
      const result = await supabase.from("elderly_profiles").update({ archived_at: shouldArchive ? new Date().toISOString() : null }).eq("id", profile.id).select().single();
      if (result.error || !result.data) throw new Error("SAVE_FAILED");
      const saved = result.data as ElderlyProfile;
      setProfiles(current => current.map(p => p.id === saved.id ? saved : p));
      if (shouldArchive && selectedId === saved.id) setSelectedId("");
      setArchiveTarget(null);
      setNotice(shouldArchive ? t.archiveDone : t.restoreDone);
    } catch {
      if (shouldArchive) setFormError(t.saveFailed);
      else setNotice(t.saveFailed);
    } finally { setSaving(false); }
  }

  const profileDescription = (profile: ElderlyProfile) => {
    const age = profileAge(profile.birth_date);
    return age === null ? t.unnamedAge : `${age} ${t.age}`;
  };
  const pageTitle = tab==="reminders"||tab==="calendar"?"安排":tab==="medication"?"用藥管理":tab==="records"?"紀錄":tab==="home"?"今日":tab==="health"?"健康紀錄":tab==="members"?"照護成員":tab==="security"?"資料與安全":tab==="profile"?"照護對象資料":tab==="profiles"?"管理照護空間":selected?"我的":"帳號設定";
  const navigatePrimary=(next:AppNavId)=>{
    if(!selected || busy)return;
    if(next==="add"){
      if(permission?.can_contribute)setInfoDialog("add");
      return;
    }

    navigate(next);
  };
  const navCurrent=tab==="home"||tab==="records"?tab:tab==="reminders"||tab==="calendar"?"reminders":"settings";
  const inSpace=Boolean(selected)&&tab!=="spaces";
  const recipient=selected&&<button type="button" className="family-recipient" onClick={openSpaceChooser} disabled={busy} aria-label={`切換照護空間，目前為${selected.name}`}>
    <RecipientMark name={selected.name}/><span><strong>{selected.name}<ChevronDown size={16} aria-hidden="true"/></strong>
    <small>{tab==="home"?new Intl.DateTimeFormat("zh-TW",{timeZone:"Asia/Taipei",month:"long",day:"numeric",weekday:"short"}).format(new Date()):pageTitle}</small></span>
  </button>;

  return (
    <main onChangeCapture={e=>{const form=(e.target as HTMLElement).closest<HTMLFormElement>("form");if(form?.closest(".care-profile-management,dialog")){
      for(const old of drafts.current)if(!old.isConnected)drafts.current.delete(old);
      drafts.current.add(form);
    }}} className="site-shell care-shell anx-app" data-screen={tab} data-setup={tab==="spaces"&&addingSpace} data-text-size={largeText ? "large" : "normal"}>
      <aside className="anx-sidebar">
        <button type="button" className="anx-brand-button" aria-label="AnxinCare，返回主頁" disabled={busy} onClick={returnToMainPage}><AppLogo /></button>
        <DesktopNavigation canAdd={Boolean(permission?.can_contribute)} current={inSpace?navCurrent:tab} hasSpace={inSpace} canManage={canManage} busy={busy} onNavigate={openDesktopTab}/>
      </aside>
      <header className="anx-header">
        {inSpace&&<div className="anx-top-context">{recipient}</div>}
        <div className="anx-desktop-tools">
          {inSpace&&<button className="anx-header-search" type="button" disabled={!permission||busy} onClick={()=>setSearchOpen(true)}><Search size={21} aria-hidden="true"/>搜尋紀錄、用藥或行程</button>}
          <ThemeToggle/>
        </div>
        {tab === "spaces" ? null : inSpace ? recipient : <button type="button" className="anx-icon-button" aria-label="返回照護空間" onClick={openSpaceChooser}><AppIcon name="back"/></button>}
        <div className="anx-mobile-header-tools">{inSpace&&<button type="button" className="anx-icon-button" aria-label="搜尋紀錄、用藥或行程" disabled={!permission||busy} onClick={()=>setSearchOpen(true)}><Search size={21} aria-hidden="true"/></button>}<ThemeToggle/></div>
      </header>

      {tab !== "assistant" && <div id="care-content" className="care-content" data-view={tab} data-space-fade={tab==="spaces"?spaceFade:undefined}>
        {tab === "spaces" && (addingSpace ? <EntryBrand/> : (
          <button type="button" className="anx-brand-button" aria-label="AnxinCare，返回主頁" disabled={busy} onClick={returnToMainPage}><EntryBrand/></button>
        ))}
        {tab === "spaces" && <CareSpaceHeader prompt={spacePage==="join"?"加入已有空間":spacePage==="create"?"想照護哪位家人？":spacePage==="care"?"有哪些照護事項需要留意？":undefined} adding={addingSpace} count={state==="ready"?active.length:undefined} headingRef={spaceHeading} />}
        {tab !== "home" && tab !== "spaces" && <div className="care-page-heading"><div><h1>{pageTitle}</h1>{tab === "profiles" && <p>{t.profilesIntro}</p>}{tab === "profile" && <p>依需要補充，所有內容都可之後再修改。</p>}</div>
          {tab === "profiles" && <button type="button" className="care-button" disabled={state !== "ready"} onClick={() => openEditor("new")}>＋ {t.addProfile}</button>}
        </div>}
        {notice && <p className="care-notice" role="status">{notice}</p>}
        {routeError&&<p className="care-notice care-notice-error" role="alert">{routeError}</p>}
        {selected&&contextError&&<div className="care-notice care-notice-error" role="alert"><p>{contextError}</p><button type="button" className="care-text-button" onClick={()=>setPermissionReload(x=>x+1)}>重新驗證權限</button></div>}
        {selected&&state==="ready"&&!permission&&!contextError&&tab!=="spaces"&&tab!=="settings"&&<p className="care-notice" role="status">正在驗證照護空間權限…</p>}
        {tab !== "settings" && state === "loading" && <p className="care-notice" role="status">{t.loading}</p>}
        {tab !== "settings" && (state === "setup" || state === "error") && <div className="care-notice care-notice-error" role="alert"><p>{state === "setup" ? t.setupRequired : t.loadFailed}</p><button type="button" className="care-button care-button-secondary" onClick={() => setReload(n => n + 1)}>{t.retry}</button></div>}

        {tab === "spaces" && state === "ready" && !addingSpace && <CareSpaceSelection profiles={active} key={userId} t={t} userId={userId} demoSpaces={demoSpaces} contexts={contexts} disabled={busy} onEnter={profile => { if (!busy) { setCompletionError(""); navigate("home",profile.id); } }} />}
        {tab === "spaces" && (spacePage==="list" || spacePage==="options") && <SpaceActions adding={addingSpace} onToggle={toggleSpaceOptions} disabled={busy||state!=="ready"} onCreate={()=>switchPage("create")} onJoin={()=>switchPage("join")} />}
        {tab==="spaces" && keepDraft && <div className="space-setup" hidden={!creating}>
          <ElderCreationWizard account={accountContact} saving={saving} error={formError} onSave={saveProfile}
            page={spacePage==="care"?2:1} onBack={()=>switchPage(spacePage==="care"?"create":"options")} onNext={()=>switchPage("care")}/>
        </div>}
        {tab==="spaces" && spacePage==="join" && <JoinSpacePage service={service} onClose={()=>switchPage("options")} onAccepted={()=>setReload(x=>x+1)}/>}

        {inSpace&&permission&&<CareGuide key={service.mode+":"+permission.user_id} mode={service.mode} context={permission}
          view={tab} busy={busy} adding={infoDialog==="add"} help={infoDialog==="help"}
          onCloseHelp={()=>setInfoDialog(null)} onOpen={openDesktopTab}/>}
        {tab === "home" && <>
          {state === "ready" && !active.length && <CareEmpty title={t.noProfiles}><button type="button" className="care-button" onClick={() => openEditor("new")}>＋ {t.addProfile}</button></CareEmpty>}
          {selected && <>
          {permission&&<FamilyDay key={selected.id} service={service} context={permission} profile={selected.id}
            instructions={selected.care_notes} revision={noteRevision+measurementRevision} onAdd={()=>navigatePrimary("add")} today/>}</>}
        </>}
        {tab==="members"&&selected&&permission&&<>
          {canManage&&<div className="family-list"><button type="button" onClick={()=>openEditor(selected,false,true)}><AppIcon name="users"/><span>聯絡人與主要照護者<small>僅供聯繫，不會授予帳號權限</small></span><AppIcon name="arrow"/></button></div>}
          <details className="anx-legacy-details"><summary>照護資料摘要</summary>
          <div className="care-dashboard-grid">
            <div className="care-dashboard-main">
              {selected && canManage && detailsReady(selected) && !selected.completion_dismissed && <ProfileCompletionCard saving={completionSaving} error={completionError} onDismiss={dismissCompletion} onComplete={() => openEditor(selected)} />}
              {selected && <CareInstructionsCard notes={selected.care_notes} editable={canManage} onEdit={() => openEditor(selected, true)} />}
            </div>
            <aside className="care-dashboard-aside">
              {selected && <CareCard title="健康與照護資訊">
                {selected.medication_allergy_status && <p className="care-account-scope">藥物過敏：{selected.medication_allergy_status === "known" ? (selected.medication_allergies || []).join("、") : selected.medication_allergy_status === "none" ? "目前無已知藥物過敏" : "尚未確認"}</p>}
                <dl className="care-information">{([[t.allergies, selected.allergy_status === "none" ? "目前無已知過敏" : selected.allergies], [t.mobility, selected.mobility_notes], [t.dietary, selected.dietary_notes]] as [string, string][]).filter(([, value]) => Boolean(value)).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
                {canManage&&<button type="button" className="care-text-button" onClick={() => openEditor(selected)}>管理照護資料</button>}
              </CareCard>}
              {selected && <p className="care-updated">{t.updated} <time dateTime={selected.updated_at}>{formatDate(selected.updated_at)}</time></p>}
            </aside>
          </div></details>
          {canManage&&<div className="guide-heading"><h2>帳號與存取權限</h2><HelpHint topic="access"/></div>}
          <MemberManagement service={service} profile={selected.id} context={permission} onChanged={()=>setPermissionReload(x=>x+1)} />
        </>}

        {tab === "records" && selected && permission && (initialRecordGroup || currentDrafts.length ?
          <CareRecordsPage noteRevision={noteRevision} key={`${userId}:${selected.id}:${recordEpoch}`} initialGroup={initialRecordGroup} initialDay={recordDay} initialItem={recordItem} drafts={currentDrafts} onDrafts={updateDrafts} service={service} profile={selected.id} context={permission} onAll={()=>navigate("records")}/> :
          <FamilyDay key={selected.id+recordEpoch} service={service} context={permission} profile={selected.id} day={recordDay} revision={noteRevision+measurementRevision} onAdd={()=>navigatePrimary("add")}/>)}
        {tab === "health" && selected && permission && <HealthDataPage measurementRevision={measurementRevision} key={`${selected.id}:${healthMetric}:${recordEpoch}`} service={service} profile={selected.id} context={permission} initialMetric={healthMetric} initialItem={recordItem} />}
        {tab === "security" && selected && <CareCard title="資料與安全"><p>{service.mode==="demo"?"目前是合成 Demo，僅保存在此瀏覽器，未連正式資料庫。":"目前資料透過登入 API 存取；每次請求仍由資料庫檢查有效成員與指派。"}</p><p>照護紀錄的編輯會保留修改歷史，可在各筆紀錄查看。權限撤銷後，伺服器會拒絕後續存取。尚未提供自助備份或復原功能，不會顯示假的備份成功。</p></CareCard>}
        {(tab === "reminders" || tab === "medication" || tab === "calendar") && selected && permission && <CareSchedulePage key={`schedule:${userId}:${selected.id}:${scheduleEpoch}`} mode={tab} reportRevision={noteRevision} service={service} profile={selected.id} context={permission} initialDay={scheduleStartDay} initialTarget={scheduleTarget} initialFilter={scheduleFilter} initialRange={scheduleRange} />}

        {tab === "profiles" && state === "ready" && <>
          {!active.length && <CareEmpty title={t.noProfiles} />}
          <div className="care-profile-grid">{active.filter(p=>contexts[p.id]?.can_manage).map(profile => <ElderProfileCard key={profile.id} profile={profile} description={profileDescription(profile)} t={t} onManage={() => openEditor(profile)} onArchive={() => { setFormError(""); setArchiveTarget(profile); }} />)}</div>
          {archived.length > 0 && <details className="care-archived"><summary>{t.archived} ({archived.length})</summary><ul>{archived.map(p => <li key={p.id}><span>{p.name}</span><button type="button" className="care-button care-button-secondary" disabled={saving} onClick={() => setArchived(p, false)}>{t.restore}</button></li>)}</ul></details>}
        </>}

        {tab === "profile" && state === "ready" && selected && canManage && <ElderProfileManager key={selected.id} profile={selected} supabase={supabase} userId={userId} focusNotes={focusNotes} focusTeam={focusTeam} onBack={() => navigate(focusTeam?"members":"settings")} onSaved={saved => { drafts.current.clear();setProfiles(current => current.map(p => p.id === saved.id ? saved : p)); navigate(focusTeam?"members":"settings"); setNotice(t.saved); }} />}

        {tab==="settings"&&inSpace&&selected&&<div className="family-account">
          <h2>照護管理</h2><div className="family-list">
            {canManage&&<>
              <button type="button" onClick={()=>openEditor(selected)}><AppIcon name="heart"/>照護對象資料<AppIcon name="arrow"/></button>
              <button type="button" onClick={()=>navigate("members")}><AppIcon name="users"/>照護成員<AppIcon name="arrow"/></button>
            </>}
            <button type="button" onClick={()=>navigate("medication")}><AppIcon name="pill"/>用藥管理<AppIcon name="arrow"/></button>
            <button type="button" onClick={()=>navigate("health")}><AppIcon name="vitals"/>健康紀錄<AppIcon name="arrow"/></button>
          </div>
          <h2>我的空間</h2><div className="family-list">
            <button type="button" onClick={openSpaceChooser}><AppIcon name="workspace"/>切換照護空間<AppIcon name="arrow"/></button>
            <button type="button" disabled={busy||state!=="ready"} onClick={()=>switchPage("create")}><AppIcon name="plus"/>新增照護空間<AppIcon name="arrow"/></button>
            <button type="button" disabled={busy} onClick={()=>switchPage("join")}><AppIcon name="join"/>加入照護空間<AppIcon name="arrow"/></button>
        {tab==="settings"&&permission&&<details className="family-disclosure"><summary>我的看診紀錄</summary>
          <CareCard title={t.recentVisits}><p className="care-muted care-account-scope">{t.accountVisits}</p>
            {visitError ? <p role="status">{t.visitsFailed}</p> : !visits.length ? <CareEmpty title={t.noVisits} text={t.noVisitsText} /> : <ol className="care-timeline">{visits.map(visit => <li key={visit.id}><span className="care-timeline-mark" aria-hidden="true"><AppIcon name="records"/></span><div><time dateTime={visit.created_at}>{formatDate(visit.created_at)}</time><h3>{t.visitEntry}</h3>{visit.summary && <p className="care-note-text">{visit.summary.slice(0, 240)}{visit.summary.length > 240 ? "…" : ""}</p>}<small>{Array.isArray(visit.questions) ? visit.questions.length : 0} {t.questions} · {Array.isArray(visit.tasks) ? visit.tasks.length : 0} {t.tasks}</small></div></li>)}</ol>}
          </CareCard>
        </details>}

            {(canManage||archived.length>0)&&<button type="button" onClick={()=>navigate("profiles")}><AppIcon name="records"/>管理與封存空間<AppIcon name="arrow"/></button>}
          </div>
          <h2>系統設定</h2><div className="family-list">
            <details className="family-disclosure"><summary>外觀設定</summary><AppearanceSettings/>{userId&&selected&&<PortraitSettings account={userId} profiles={[selected]} demos={demoSpaces}/>}</details>
            <button type="button" onClick={()=>navigate("security")}><AppIcon name="shield"/>資料與安全<AppIcon name="arrow"/></button>
            <button type="button" onClick={()=>setInfoDialog("help")}><AppIcon name="alert"/>使用說明<AppIcon name="arrow"/></button>
            <div className="care-settings-controls">{controls}</div>
          </div>
        </div>}
        {tab === "settings" && !inSpace && <>{userId&&<PortraitSettings account={userId} profiles={active} demos={demoSpaces}/>}<AppearanceSettings/><div className="care-settings-grid" id="anx-account-settings"><CareCard title={t.account}><p className="care-note-text">{email}</p><p className="care-muted">{t.settingsIntro}</p><div className="care-settings-controls">{controls}</div></CareCard><CareCard title={t.privacy}><p>{t.privacyText}</p>{selected&&<a href={careHref({view:"security",space:selected.id})}>查看資料與安全說明</a>}</CareCard></div>{nativePreview?<CareCard title="App 測試版"><p>僅儲存此裝置的合成測試資料。正式登入與雲端同步尚未接通。</p></CareCard>:<InstallGuide/>}</>}
      </div>}

      <div hidden={tab !== "assistant"} className="care-assistant"><header className="anx-assistant-heading"><p className="anx-kicker">看診工具</p><h1>看診助手</h1></header>{children}</div>
      {inSpace?<AppNavigation current={navCurrent} disabled={busy} canAdd={Boolean(permission?.can_contribute)} openSheet={infoDialog==="add"?infoDialog:null} onNavigate={navigatePrimary} />:addingSpace?null:<AccountNavigation current={tab} busy={busy} onNavigate={openDesktopTab}/>}
      {searchOpen&&selected&&permission&&<WorkspaceSearch key={selected.id} service={service} profile={selected.id} name={selected.name} onClose={()=>setSearchOpen(false)} onSchedule={item=>{window.location.hash=careHref({view:scheduleOwner(item.rule.schedule_type),space:selected.id,date:item.day,item:item.schedule_id});}} onRecords={(group,id,day)=>{window.location.hash=careHref({view:"records",space:selected.id,group,date:day,item:id});}}/>}
      {infoDialog==="add" && inSpace && selected && permission?.can_contribute &&
        <QuickAddSheet key={selected.id} context={permission} profile={selected.id} name={selected.name} service={service}
          onClose={()=>setInfoDialog(null)}
          onSaved={(kind,message)=>{
            if(kind==="measurement")setMeasurementRevision(n=>n+1);
            else setNoteRevision(n=>n+1);
            setInfoDialog(null);
            setNotice(message);
          }}/>}
      {infoDialog==="help"&&(!inSpace||!permission)&&<HelpCenter context={null} onClose={()=>setInfoDialog(null)}/>}
      {editor && <CareDialog title={t.addProfile} closeLabel={t.close} busy={saving} className="care-wizard-dialog" onClose={() => setEditor(null)}><ElderCreationWizard onSave={saveProfile} saving={saving} error={formError} account={accountContact} /></CareDialog>}
      {archiveTarget && <CareDialog title={t.archiveTitle} closeLabel={t.close} busy={saving} onClose={() => setArchiveTarget(null)}><p className="care-confirm-text">{archiveTarget.name}：{t.archiveText}</p>{formError && <p className="care-notice care-notice-error" role="alert">{formError}</p>}<div className="care-form-actions"><button type="button" className="care-button care-button-secondary" disabled={saving} onClick={() => setArchiveTarget(null)}>{t.cancel}</button><button type="button" className="care-button" disabled={saving} onClick={() => setArchived(archiveTarget, true)}>{saving ? t.saving : t.archive}</button></div></CareDialog>}
    </main>
  );
}
