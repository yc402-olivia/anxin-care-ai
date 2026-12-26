import { useRef, useState } from "react";
import type { DemoPortrait, DemoSpace } from "./designModel";
import type { ElderlyProfile } from "./profiles";
import { CareDialog } from "./components";

const prefix = "anxin:portrait:v1:";
const photoKey = (account:string, id:string) => prefix + account + ":" + id;

export function clearPreviewPhotos(account:string) {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(prefix + account + ":")) localStorage.removeItem(key);
  }
}

function storedPhoto(key:string) {
  try {
    const url = localStorage.getItem(key);
    return url?.startsWith("data:image/jpeg;base64,") ? url : "";
  } catch { return ""; }
}

type Identity = { account:string; id:string; person?:DemoPortrait };

export function SpacePortrait({account,id,person,preview}:Identity & {preview?:string}) {
  const photo = preview ?? storedPhoto(photoKey(account,id));
  const tone = person ?? (["mother","father","grandmother"][Array.from(id).reduce((n,c)=>n+c.charCodeAt(0),0)%3]);
  return photo ? <img alt="" className="space-portrait" src={photo}/> :
    <svg aria-hidden="true" className="space-portrait silhouette" data-tone={tone} viewBox="0 0 120 120">
      <path fill="currentColor" d="M60 24C46 24 39 34 39 48C39 58 43 65 48 71
        C50 74 49 79 45 81L29 88C20 92 16 98 14 107L12 120H108L106 107
        C104 98 100 92 91 88L75 81C71 79 70 74 72 71C77 65 81 58 81 48
        C81 34 74 24 60 24Z"/>
    </svg>;
}

// Keep only a small square thumbnail, without the original image metadata.
export function saveSpacePhoto(account:string,id:string,photo:string) {
  localStorage.setItem(photoKey(account,id),photo);
}

export async function makeThumbnail(file:File) {
  if (!["image/jpeg","image/png","image/webp"].includes(file.type)) throw Error("請選擇 JPG、PNG 或 WebP 圖片。");
  if (file.size > 12*1024*1024) throw Error("請選擇小於 12 MB 的圖片。");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 384;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error();
    const size = Math.min(image.naturalWidth,image.naturalHeight);
    ctx.fillStyle = "#eff7fa";
    ctx.fillRect(0,0,384,384);
    ctx.drawImage(image,(image.naturalWidth-size)/2,(image.naturalHeight-size)/2,size,size,0,0,384,384);
    return canvas.toDataURL("image/jpeg",.87);
  } catch { throw Error("無法讀取圖片，請更換檔案。"); }
  finally { URL.revokeObjectURL(url); }
}

function PhotoRow({name,...identity}:Identity & {name:string}) {
  const key = photoKey(identity.account,identity.id);
  const [saved,setSaved] = useState(()=>storedPhoto(key));
  const [draft,setDraft] = useState<string|null>(null);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  async function choose(file:File) {
    setLoading(true);
    setError("");
    try { setDraft(await makeThumbnail(file)); }
    catch (err) { setError((err as Error).message); }
    finally { setLoading(false); }
  }
  function save() {
    if (draft===null) return;
    try {
      if (draft) localStorage.setItem(key,draft);
      else localStorage.removeItem(key);
      setSaved(draft);
      setDraft(null);
      setError("");
    } catch { setError("瀏覽器無法儲存頭像，請檢查儲存空間與權限。"); }
  }
  return <div className="portrait-row">
    <SpacePortrait {...identity} preview={saved}/>
    <strong>{name}</strong>
    <input hidden type="file" aria-label={name+"的照片"} ref={input} accept="image/jpeg,image/png,image/webp"
      onChange={e=>{const file=e.target.files?.[0]; e.target.value=""; if(file) void choose(file);}}/>
    <button type="button" disabled={loading} onClick={()=>input.current?.click()}>{loading?"處理中…":saved?"更換照片":"上傳照片"}</button>
    {saved&&<button type="button" disabled={loading} onClick={()=>{setError("");setDraft("");}}>移除</button>}
    {error&&draft===null&&<p role="alert">{error}</p>}
    {draft!==null&&<CareDialog title={draft?"預覽頭像":"移除照片並恢復預設頭像？"} closeLabel="取消" onClose={()=>{setDraft(null);setError("");}}>
      <div className="portrait-preview">
        <SpacePortrait {...identity} preview={draft}/>
        <strong>{name}</strong>
        {error&&<p role="alert">{error}</p>}
        <button type="button" className="care-button" onClick={save}>{draft?"儲存頭像":"確認移除"}</button>
      </div>
    </CareDialog>}
  </div>;
}

export function PortraitSettings({account,profiles,demos}:{account:string;profiles:ElderlyProfile[];demos:DemoSpace[]}) {
  if (!profiles.length) return null;
  return <section className="anx-panel portrait-settings">
    <h2>照護空間頭像</h2>
    <p>照片會置中裁切，只保存在這個瀏覽器，不會同步給其他成員。</p>
    {profiles.map(p=><PhotoRow key={photoKey(account,p.id)} account={account} id={p.id} name={p.name}
       person={demos.find(d=>d.spaceId===p.id)?.portrait}/>)}
  </section>;
}
