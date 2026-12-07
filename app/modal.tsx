"use client";

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

export default function Modal({ title, onClose, children, wide = false, dismissible = true }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean; dismissible?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={dialog} className={`dialog${wide ? " dialog-wide" : ""}`} aria-labelledby="modal-title"
      onCancel={(event) => { event.preventDefault(); if (dismissible) onClose(); }}
      onClick={(event) => { if (dismissible && event.target === event.currentTarget) onClose(); }}>
      <div className="dialog-inner">
        <div className="dialog-heading"><h2 id="modal-title">{title}</h2><button autoFocus type="button" className="icon-button" aria-label="Kapat" disabled={!dismissible} onClick={onClose}><X size={19} /></button></div>
        {children}
      </div>
    </dialog>
  );
}
