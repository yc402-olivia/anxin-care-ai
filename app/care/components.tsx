"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Inbox, X } from "lucide-react";

export function CareCard({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return <section className={`care-card ${className}`}><h2>{title}</h2>{children}</section>;
}

export function CareEmpty({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return <div className="care-empty"><span className="care-empty-icon" aria-hidden="true"><Inbox size={20}/></span><div><h3>{title}</h3>{text && <p>{text}</p>}{children}</div></div>;
}

/** Native modal keeps keyboard focus inside and restores it when closed. */
export function CareDialog({ title, closeLabel, onClose, busy = false, children, className = "" }: {
  title: string; closeLabel: string; onClose: () => void; busy?: boolean; children: ReactNode; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('input:not([type="checkbox"]), textarea, select')?.focus();
    const closed = () => close.current();
    dialog.addEventListener("close", closed);
    return () => {
      dialog.removeEventListener("close", closed);
      dialog.close();
      // On unmount the browser may already have lost the modal’s native focus origin.
      window.requestAnimationFrame(() => {
        if (opener instanceof HTMLElement && opener.isConnected && document.activeElement === document.body) opener.focus();
      });
    };
  }, []);
  return (
    <dialog ref={ref} className={`care-dialog ${className}`} aria-labelledby="care-dialog-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <header><h2 id="care-dialog-title">{title}</h2><button type="button" className="care-icon-button" aria-label={closeLabel} onClick={onClose} disabled={busy}><X size={20} aria-hidden="true"/></button></header>
      <div className="care-dialog-body">{children}</div>
    </dialog>
  );
}
