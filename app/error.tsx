"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { buttonClass } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center px-5">
      <div className="glass-strong w-full max-w-lg rounded-3xl p-8 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-amber-500/25 bg-amber-500/10 text-amber-400">
          <AlertTriangle className="h-7 w-7" />
        </div>
        <h1 className="mt-5 text-xl font-semibold text-white">Qualcosa è andato storto</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-slate-400">
          Si è verificato un errore imprevisto. Riprova; se il problema persiste contatta lo staff.
        </p>
        {error.digest && (
          <p className="mt-3 font-mono text-[11px] text-slate-600">Codice: {error.digest}</p>
        )}
        <button type="button" onClick={reset} className={buttonClass({ className: "mt-6" })}>
          <RefreshCw className="h-4 w-4" /> Riprova
        </button>
      </div>
    </div>
  );
}
