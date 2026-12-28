import { SpaceBackButton } from "./SpaceBackButton";
import { MailOpen, UserRoundPlus } from "lucide-react";
import { SpacePortrait } from "./SpacePortrait";
import { type Ref } from "react";
import type { ElderlyProfile } from "./profiles";
import type { CareText } from "./copy";
import { AppIcon, RoleBadge } from "./AppDesign";
import { presentationRole, type DemoSpace } from "./designModel";
import type { SpaceContext } from "./part2Model";

export function CareSpaceHeader({ count, headingRef, adding, prompt }: {
  prompt?:string; adding:boolean; count?: number; headingRef: Ref<HTMLHeadingElement>;
}) {
  return <header className="anx-workspaces-heading">
    <h1 id="anx-spaces-title" className="space-prompt" tabIndex={-1} ref={headingRef}>
      {prompt ?? (adding ? "想如何開始？" : count === 0 ? "建立新空間，或加入家人的照護空間。" : "今天想查看誰的照護紀錄？")}
    </h1>
  </header>;
}

export function SpaceActions({adding, disabled, onToggle, onCreate, onJoin}: {
  adding: boolean; disabled: boolean; onToggle: () => void; onCreate: () => void; onJoin: () => void;
}) {
  if (!adding) return <div className="mist-actions">
    <button type="button" className="space-add" disabled={disabled} onClick={onToggle}>
      <AppIcon name="plus"/>新增空間
    </button>
  </div>;

  return <section className="space-options" aria-labelledby="anx-spaces-title">
    <div className="space-choices">
      <button type="button" disabled={disabled} onClick={onCreate}>
        <span className="choice-symbol"><UserRoundPlus aria-hidden="true" strokeWidth={1.45}/></span>
        <strong>建立新空間</strong>
        <small>為家人開設專屬空間</small>
      </button>
      <button type="button" disabled={disabled} onClick={onJoin}>
        <span className="choice-symbol"><MailOpen aria-hidden="true" strokeWidth={1.45}/></span>
        <strong>加入已有空間</strong>
        <small>查看並接受家人的邀請</small>
      </button>
    </div>
    <div className="mist-actions">
      <SpaceBackButton onClick={onToggle}/>
    </div>
  </section>;
}

export function CareSpaceSelection({ profiles, t, onEnter, userId, disabled, demoSpaces = [], contexts = {} }: {
  profiles: ElderlyProfile[]; t: CareText; onEnter: (profile: ElderlyProfile) => void;
  userId: string | null; disabled: boolean; demoSpaces?: DemoSpace[];
  contexts?: Record<string,SpaceContext>;
}) {
  if(!profiles.length)return <div className="anx-workspaces-empty"><AppIcon name="workspace"/><p>{t.noProfiles}</p></div>;
  return <ul className="space-people" aria-labelledby="anx-spaces-title">
    {profiles.map(profile=>{
      const demo=demoSpaces.find(space=>space.spaceId===profile.id);
      const grant=contexts[profile.id]?.user_id===userId?contexts[profile.id]:undefined;
      const role=grant?grant.role==="admin"?"administrator":grant.role==="caregiver"?"caregiver":null:presentationRole(profile.id,userId,profile.user_id,demo);
      const roleId=`workspace-role-${profile.id}`;
      return <li key={profile.id}>
        <button type="button" className="space-person" disabled={disabled} aria-label={`${t.enterSpace}：${profile.name}`} aria-describedby={roleId} onClick={()=>onEnter(profile)}>
          <SpacePortrait account={userId??""} id={profile.id} person={demo?.portrait}/>
          <span className="mist-person">
            <strong>{profile.name}</strong>
            <span id={roleId}>{role?<RoleBadge role={role}/>:<span className="anx-role">{grant?.role==="member"?"唯讀成員":"角色待確認"}</span>}</span>
          </span>
        </button>
      </li>;
    })}
  </ul>;
}
