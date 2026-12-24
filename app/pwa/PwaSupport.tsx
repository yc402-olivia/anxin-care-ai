"use client";

import { useEffect, useState } from "react";
import { keyboardOccludesViewport } from "./keyboardViewport";

/** Transport/install support only. Never reads or stores care data or auth tokens. */
export function PwaSupport({nativePreview=false}:{nativePreview?:boolean}={}) {
  const [offline, setOffline] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    // Native assets are versioned by the App bundle, not by a web service worker.
    if(nativePreview)return;
    let disposed = false;
    let registration: ServiceWorkerRegistration | undefined;
    // First installation is not an update and must not interrupt the current form.
    let hadController = Boolean(navigator.serviceWorker?.controller);
    const connection = () => setOffline(!navigator.onLine);
    const checkUpdate = () => {
      connection();
      if (document.visibilityState === "visible" && navigator.onLine) {
        void registration?.update().catch(() => { /* Retry on next focus/connection. */ });
      }
    };
    const controllerChanged = () => {
      if (hadController) setUpdateAvailable(true);
      hadController = true;
    };
    connection();
    window.addEventListener("online", checkUpdate);
    window.addEventListener("offline", connection);
    document.addEventListener("visibilitychange", checkUpdate);
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.addEventListener("controllerchange", controllerChanged);
      void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then(value => {
          if (disposed) return;
          registration = value;
          checkUpdate();
        }).catch(() => { if (!disposed) setUnavailable(true); });
    }
    return () => {
      disposed = true;
      window.removeEventListener("online", checkUpdate);
      window.removeEventListener("offline", connection);
      document.removeEventListener("visibilitychange", checkUpdate);
      navigator.serviceWorker?.removeEventListener("controllerchange", controllerChanged);
    };
  }, [nativePreview]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    let frame = 0;
    let restingHeight = window.innerHeight;
    let restingWidth = window.innerWidth;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const focused = document.activeElement;
        const editing = focused instanceof HTMLElement && focused.matches("input, textarea, select, [contenteditable=true]");
        // Android may resize both the layout and visual viewport; compare
        // with the last unoccluded height as well as the iOS viewport delta.
        if (Math.abs(window.innerWidth - restingWidth) > 40) {
          restingWidth = window.innerWidth;
          restingHeight = window.innerHeight;
        }
        if (!editing || window.innerHeight > restingHeight) restingHeight = window.innerHeight;
        const keyboard = keyboardOccludesViewport(editing,viewport.scale,window.innerHeight,viewport.height,restingHeight);
        root.dataset.appKeyboard = keyboard ? "open" : "closed";
        root.style.setProperty("--app-visible-height", `${viewport.height}px`);
        root.style.setProperty("--app-visible-top", `${viewport.offsetTop}px`);
        if (keyboard && focused instanceof HTMLElement) {
          const rect = focused.getBoundingClientRect();
          if (rect.bottom > viewport.offsetTop + viewport.height - 20 || rect.top < viewport.offsetTop) {
            focused.scrollIntoView({ block: "nearest", behavior: "instant" });
          }
        }
      });
    };
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    document.addEventListener("focusin", measure);
    document.addEventListener("focusout", measure);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
      document.removeEventListener("focusin", measure);
      document.removeEventListener("focusout", measure);
      delete root.dataset.appKeyboard;
      root.style.removeProperty("--app-visible-height");
      root.style.removeProperty("--app-visible-top");
    };
  }, []);

  if (!offline && !updateAvailable && !unavailable) return null;
  return <aside className="app-connection-notice care-notice" aria-label="App 連線與更新狀態">
    <div role="status" aria-live="polite">
      {offline && <p>目前網路未連線。此 App 不提供離線保存；請連線後再送出，並確認畫面顯示儲存成功。</p>}
      {updateAvailable && <p>有新版本可用。請先完成並儲存目前操作，再重新載入；未儲存的輸入不會保留。</p>}
      {unavailable && <p>目前無法啟用 App 更新檢查，仍可使用瀏覽器操作。請稍後重新開啟。</p>}
    </div>
    {(updateAvailable || unavailable) && <button type="button" className="care-button" disabled={offline} onClick={() => window.location.reload()}>重新載入</button>}
  </aside>;
}
