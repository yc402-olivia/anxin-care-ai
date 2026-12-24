import type { Ref } from "react";
import type { ElderlyProfile } from "./profiles";
import type { CareText } from "./copy";
import { AppIcon, RoleBadge } from "./AppDesign";
import { presentationRole, type DemoSpace } from "./designModel";
import type { SpaceContext } from "./part2Model";

export function CareSpaceHeader({ count, headingRef, disabled, onCreate, onJoin }: {
  count?: number; headingRef: Ref<HTMLHeadingElement>; disabled: boolean; onCreate: () => void; onJoin: () => void;
}) {
  return <header className="anx-workspaces-heading">
    <div className="anx-workspaces-title"><h1 id="anx-spaces-title" tabIndex={-1} ref={headingRef}>我的照護空間</h1>
      {count!==undefined&&<p className="anx-workspaces-count"><strong>{count}</strong> 個照護空間</p>}
    </div>
    <div className="anx-workspaces-actions">
      <button type="button" className="anx-soft-button" disabled={disabled} onClick={onJoin}><AppIcon name="join"/>加入空間</button>
      <button type="button" className="care-button" disabled={disabled} onClick={onCreate}><AppIcon name="plus"/>建立空間</button>
    </div>
  </header>;
}

const workspaceTones=["blue","violet","mint","peach"];
const workspaceTone=(id:string)=>workspaceTones[Array.from(id).reduce((hash,c)=>(hash+c.charCodeAt(0))%workspaceTones.length,0)];

export function CareSpaceSelection({ profiles, t, onEnter, userId, disabled, demoSpaces = [], contexts = {} }: {
  profiles: ElderlyProfile[]; t: CareText; onEnter: (profile: ElderlyProfile) => void;
  userId: string | null; disabled: boolean; demoSpaces?: DemoSpace[];
  contexts?: Record<string,SpaceContext>;
}) {
  if(!profiles.length)return <div className="anx-workspaces-empty"><AppIcon name="workspace"/><p>{t.noProfiles}</p></div>;
  return <ul className="anx-workspaces-grid" aria-labelledby="anx-spaces-title">
    {profiles.map(profile=>{
      const demo=demoSpaces.find(space=>space.spaceId===profile.id);
      const grant=contexts[profile.id]?.user_id===userId?contexts[profile.id]:undefined;
      const role=grant?grant.role==="admin"?"administrator":grant.role==="caregiver"?"caregiver":null:presentationRole(profile.id,userId,profile.user_id,demo);
      const roleId=`workspace-role-${profile.id}`;
      return <li key={profile.id}>
        <button type="button" className="anx-workspace-card" data-tone={workspaceTone(profile.id)} disabled={disabled} aria-label={`${t.enterSpace}：${profile.name}`} aria-describedby={roleId} onClick={()=>onEnter(profile)}>
          <span className="anx-workspace-card-top"><span className="anx-workspace-symbol"><AppIcon name="workspace"/></span><span className="anx-workspace-role" id={roleId}>{role?<RoleBadge role={role}/>:<span className="anx-role">{grant?.role==="member"?"唯讀成員":"角色待確認"}</span>}</span></span>
          <span className="anx-workspace-card-copy"><strong>{profile.name}</strong></span>
          <span className="anx-workspace-card-enter" aria-hidden="true"><span>{t.enterSpace}</span><AppIcon name="arrow" className="anx-workspace-arrow"/></span>
        </button>
      </li>;
    })}
  </ul>;
}
