"use client";

import { Check, Copy, X } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";

export function DialogTrigger({ label, title, children, className = "btn", drawer = false }: {
  label: ReactNode; title: string; children: ReactNode; className?: string; drawer?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  return <>
    <button type="button" className={className} onClick={() => dialog.current?.showModal()}>{label}</button>
    <dialog ref={dialog} className={`ui-dialog${drawer ? " ui-drawer" : ""}`} aria-labelledby={id}>
      <div className="ui-dialog-header"><h2 id={id}>{title}</h2><button className="btn ghost icon-button" type="button"
        aria-label="Chiudi" onClick={() => dialog.current?.close()}><X size={16} /></button></div>
      <div className="ui-dialog-body">{children}</div>
    </dialog>
  </>;
}

export function CopyableId({ value }: { value: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");
  return <span className="row">
    <code>{value}</code>
    <button type="button" className="btn ghost sm icon-button" aria-label={`Copia ${value}`} title="Copia identificativo" onClick={async () => {
      try { await navigator.clipboard.writeText(value); setStatus("copied"); }
      catch { setStatus("error"); }
    }}>{status === "copied" ? <Check size={14} /> : <Copy size={14} />}</button>
    <span role="status" className={status === "error" ? "small error-text" : "sr-only"}>
      {status === "copied" ? "Identificativo copiato" : status === "error" ? "Copia non disponibile" : ""}
    </span>
  </span>;
}

export function SubmitButton({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return <button className="btn primary" disabled={pending}>{pending ? "Salvataggio…" : children}</button>;
}

export function RefreshButton() {
  const router = useRouter();
  return <button className="btn" type="button" onClick={() => router.refresh()}>Aggiorna</button>;
}
