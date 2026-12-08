"use client";

import { useState, useTransition } from "react";
import { Loader2, LogOut, MonitorSmartphone, ShieldAlert } from "lucide-react";
import { Alert, Badge } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { revokeOtherSessions, revokeSession } from "@/app/actions/settings";

export type SessionItem = {
  id: string;
  ip: string | null;
  userAgent: string | null;
  lastUsedAt: Date;
  createdAt: Date;
  current: boolean;
};

function deviceLabel(userAgent: string | null) {
  if (!userAgent) return "Dispositivo sconosciuto";
  const ua = userAgent.toLowerCase();
  const browser = ua.includes("edg/")
    ? "Edge"
    : ua.includes("chrome")
      ? "Chrome"
      : ua.includes("firefox")
        ? "Firefox"
        : ua.includes("safari")
          ? "Safari"
          : "Browser";
  const os = ua.includes("windows")
    ? "Windows"
    : ua.includes("android")
      ? "Android"
      : ua.includes("iphone") || ua.includes("ipad")
        ? "iOS"
        : ua.includes("mac os")
          ? "macOS"
          : ua.includes("linux")
            ? "Linux"
            : "";
  return os ? `${browser} · ${os}` : browser;
}

export function SessionsManager({ sessions }: { sessions: SessionItem[] }) {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: boolean; error?: string }>, successMessage: string) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          setError(result.error ?? "Operazione non riuscita.");
          return;
        }
        setNotice(successMessage);
      } catch {
        // redirect lato server: la navigazione interrompe il flusso
      }
    });
  }

  return (
    <section className="glass rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-brand-500/25 bg-brand-500/10 text-brand-300">
            <MonitorSmartphone className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-[14.5px] font-semibold text-white">Sessioni attive</h2>
            <p className="text-[11.5px] text-slate-500">Dispositivi collegati al tuo account.</p>
          </div>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={isPending || sessions.length <= 1}
          onClick={() => run(revokeOtherSessions, "Tutte le altre sessioni sono state revocate.")}
        >
          {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogOut className="h-3.5 w-3.5" />}
          Revoca le altre
        </Button>
      </div>

      {error && (
        <Alert tone="danger" className="mt-4">
          {error}
        </Alert>
      )}
      {notice && (
        <Alert tone="success" className="mt-4">
          {notice}
        </Alert>
      )}

      <ul className="mt-4 space-y-2">
        {sessions.map((session) => (
          <li
            key={session.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[12.5px] font-semibold text-slate-200">
                  {deviceLabel(session.userAgent)}
                </p>
                {session.current && <Badge tone="success">Questa sessione</Badge>}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {session.ip ? `IP ${session.ip} · ` : ""}
                ultimo accesso{" "}
                {session.lastUsedAt.toLocaleString("it-IT", {
                  day: "2-digit",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isPending}
              onClick={() =>
                run(
                  () => revokeSession(session.id),
                  session.current ? "" : "Sessione revocata."
                )
              }
            >
              <LogOut className="h-3.5 w-3.5" />
              {session.current ? "Esci" : "Revoca"}
            </Button>
          </li>
        ))}
      </ul>

      <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/[0.05] px-3.5 py-3 text-[11.5px] leading-relaxed text-amber-200/80">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Se non riconosci una sessione, revocala immediatamente e cambia le credenziali Discord.
      </p>
    </section>
  );
}
