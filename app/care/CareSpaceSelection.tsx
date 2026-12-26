import { useId, useState, type Ref } from "react";
import type { ElderlyProfile } from "./profiles";
import type { CareText } from "./copy";
import { AppIcon, BrandMark, RoleBadge } from "./AppDesign";
import { presentationRole, type DemoSpace } from "./designModel";
import type { SpaceContext } from "./part2Model";

export function CareSpaceHeader({ headingRef }: { headingRef: Ref<HTMLHeadingElement> }) {
  return <header className="space-welcome">
    <BrandMark />
    <p className="space-eyebrow" lang="en">WELCOME BACK</p>
    <h1 id="anx-spaces-title" tabIndex={-1} ref={headingRef}>你要進入哪個照護空間？</h1>
    <p>選擇一位長輩，繼續查看最新的照護紀錄。</p>
  </header>;
}

export function CareSpaceSelection({ profiles, t, onEnter, onCreate, onJoin, userId, disabled, demoSpaces = [], contexts = {} }: {
  profiles: ElderlyProfile[]; t: CareText; onEnter: (profile: ElderlyProfile) => void;
  onCreate: () => void; onJoin: () => void;
  userId: string | null; disabled: boolean; demoSpaces?: DemoSpace[];
  contexts?: Record<string, SpaceContext>;
}) {
  const groupId = useId();
  const [expanded, setExpanded] = useState(true);
  // The draft belongs to this picker only. Never switch workspaces on a radio change.
  const [choice, setChoice] = useState(() => profiles[0]?.id);
  const profile = profiles.find(item => item.id === choice);

  function identity(item: ElderlyProfile) {
    const demo = demoSpaces.find(space => space.spaceId === item.id);
    const grant = contexts[item.id]?.user_id === userId ? contexts[item.id] : undefined;
    const role = grant
      ? grant.role === "admin" ? "administrator" : grant.role === "caregiver" ? "caregiver" : null
      : presentationRole(item.id, userId, item.user_id, demo);
    return <>
      <strong>{item.name}</strong>
      {role ? <RoleBadge role={role} /> : <span className="anx-role">{grant?.role === "member" ? "唯讀成員" : "角色待確認"}</span>}
    </>;
  }

  return <>
    <section className="space-picker" aria-labelledby="space-picker-title">
      <h2 id="space-picker-title">選擇照護空間</h2>
      {profiles.length ? <>
        <button type="button" className="space-current" disabled={disabled} aria-expanded={expanded}
          aria-controls={groupId} onClick={() => setExpanded(open => !open)}>
          <AppIcon name="workspace" />
          <span className="anx-sr-only">目前選擇：</span>
          {profile ? identity(profile) : <strong>請重新選擇照護空間</strong>}
          <AppIcon name="arrow" className="space-chevron" />
        </button>
        <fieldset id={groupId} hidden={!expanded} className="space-options" disabled={disabled}>
          <legend className="anx-sr-only">選擇照護空間</legend>
          {profiles.map(item => <label key={item.id} className="space-option">
            <input type="radio" name={groupId} value={item.id} checked={profile?.id === item.id}
              onChange={() => setChoice(item.id)} />
            <AppIcon name="home" />
            {identity(item)}
            <AppIcon name="check" className="space-check" />
          </label>)}
        </fieldset>
        <button type="button" className="care-button space-enter" disabled={disabled || !profile}
          onClick={() => { if (profile && !disabled) onEnter(profile); }}>
          {t.enterSpace}<span aria-hidden="true">→</span>
        </button>
      </> : <p className="space-empty" role="status">{t.noProfiles}<br/>收到家人邀請，請選「加入其他空間」。要自己開始，請選「建立新空間」。</p>}
      <div className="space-actions">
        <button type="button" disabled={disabled} onClick={onJoin}><AppIcon name="join" />加入其他空間</button>
        <button type="button" disabled={disabled} onClick={onCreate}><AppIcon name="plus" />建立新空間</button>
      </div>
    </section>
    <p className="space-hint">你可以隨時在主畫面切換其他照護空間</p>
  </>;
}
