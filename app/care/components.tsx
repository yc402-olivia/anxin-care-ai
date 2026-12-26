"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Inbox, X } from "lucide-react";

export function CareCard({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return <section className={`care-card ${className}`}><h2>{title}</h2>{children}</section>;
}

export function CareEmpty({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return <div className="care-empty"><span className="care-empty-icon" aria-hidden="true"><Inbox size={20}/></span><div><h3>{title}</h3>{text && <p>{text}</p>}{children}</div></div>;
}

/** Native modal keeps keyboard focus inside and restores it when closed. */
export function CareDialog({ title, closeLabel, onClose, busy = false, children, className = "", dismissible = false }: {
  dismissible?: boolean; title: string; closeLabel: string; onClose: () => void; busy?: boolean; children: ReactNode; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const swipe = useRef<number|null>(null);
  const titleId = useId();
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    // On a phone, open the sheet without summoning the keyboard. The close
    // button remains a valid focus target for keyboard and screen reader users.
    const phone = window.matchMedia("(max-width: 700px)").matches;
    if (phone) dialog.querySelector<HTMLElement>("header button")?.focus({preventScroll:true});
    else dialog.querySelector<HTMLElement>('input:not([type="checkbox"]), textarea, select')?.focus();
    // A sticky submit footer must not obscure newly inserted validation
    // messages. Scroll only the dialog's visible alert, without changing focus.
    let alertFrame = 0;
    const observer = phone ? new MutationObserver(records => {
      if (!records.some(record => record.type==="childList" && [...record.addedNodes].some(node => node instanceof Element && (node.matches('[role="alert"]') || node.querySelector('[role="alert"]'))))) return;
      cancelAnimationFrame(alertFrame);
      alertFrame = requestAnimationFrame(() => {
        const alert = [...dialog.querySelectorAll<HTMLElement>('[role="alert"]')].find(node => node.getClientRects().length > 0);
        alert?.scrollIntoView({block:"nearest",behavior:"auto"});
      });
    }) : null;
    observer?.observe(dialog,{childList:true,subtree:true});
    const outside = (event: MouseEvent) => {
      if(!dismissible || event.target!==dialog)return;
      const rect=dialog.getBoundingClientRect();
      if(event.clientY<rect.top||event.clientY>rect.bottom||event.clientX<rect.left||event.clientX>rect.right)close.current();
    };
    dialog.addEventListener("click",outside);
    const closed = () => close.current();
    dialog.addEventListener("close", closed);
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(alertFrame);
      dialog.removeEventListener("click",outside);
      dialog.removeEventListener("close", closed);
      dialog.close();
      // On unmount the browser may already have lost the modal’s native focus origin.
      window.requestAnimationFrame(() => {
        if (opener instanceof HTMLElement && opener.isConnected && document.activeElement === document.body) opener.focus();
      });
    };
  }, [dismissible]);
  return (
    <dialog ref={ref} className={`care-dialog ${className}`} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <header onTouchStart={event=>{if(dismissible)swipe.current=event.touches[0].clientY;}}
        onTouchEnd={event=>{if(!busy&&swipe.current!==null&&event.changedTouches[0].clientY-swipe.current>72)onClose();swipe.current=null;}}>
        <h2 id={titleId}>{title}</h2><button type="button" className="care-icon-button" aria-label={closeLabel} onClick={onClose} disabled={busy}><X size={20} aria-hidden="true"/></button></header>
      <div className="care-dialog-body">{children}</div>
    </dialog>
  );
}
