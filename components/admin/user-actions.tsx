"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, Check, Loader2, ShieldCheck, UserCheck, UserX } from "lucide-react";
import { Alert, Badge } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { setUserRole, setUserSuspension, setUserVerification } from "@/app/actions/admin";

export function UserAdminControls({
  userId,
  isSuspended,
  suspensionReason,
  verificationStatus,
  roles,
  assignedRoleIds,
}: {
  userId: string;
  isSuspended: boolean;
  suspensionReason: string | null;
  verificationStatus: string;
  roles: { id: string; name: string; key: string }[];
  assignedRoleIds: string[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reason, setReason] = useState(suspensionReason ?? "");
  const [verification, setVerification] = useState(verificationStatus);
  const [verificationMessage, setVerificationMessage] = useState("");
  const [selectedRole, setSelectedRole] = useState(roles[0]?.id ?? "");
  const [roleState, setRoleState] = useState<Record<string, boolean>>(
    Object.fromEntries(roles.map((role) => [role.id, assignedRoleIds.includes(role.id)]))
  );
  const [isPending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: boolean; error?: string }>, message: string) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          setError(result.error ?? "Operazione non riuscita.");
          return;
        }
        setNotice(message);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Operazione non riuscita.");
      }
    });
  }

  return (
    <div className="space-y-5">
      {error && <Alert tone="danger">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <section className="glass rounded-2xl p-5">
        <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
          <ShieldCheck className="h-4 w-4 text-brand-400" /> Verifica Discord
        </h2>
        <div className="mt-3 space-y-3">
          <Field label="Stato verifica" htmlFor="verification">
            <Select
              id="verification"
              value={verification}
              onChange={(event) => setVerification(event.target.value)}
            >
              {["UNVERIFIED", "VERIFIED", "FAILED", "UNAUTHORIZED"].map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Messaggio" htmlFor="verification-message" hint="Facoltativo, visibile all'utente.">
            <Input
              id="verification-message"
              value={verificationMessage}
              onChange={(event) => setVerificationMessage(event.target.value)}
              maxLength={500}
              placeholder="Motivazione della modifica…"
            />
          </Field>
          <Button
            type="button"
            size="sm"
            disabled={isPending}
            onClick={() =>
              run(
                () =>
                  setUserVerification({
                    userId,
                    status: verification,
                    message: verificationMessage,
                  }),
                "Stato di verifica aggiornato."
              )
            }
          >
            {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            Salva verifica
          </Button>
        </div>
      </section>

      <section className="glass rounded-2xl p-5">
        <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
          <UserCheck className="h-4 w-4 text-brand-400" /> Ruoli
        </h2>
        <p className="mt-0.5 text-[11px] text-slate-500">
          I ruoli assegnati manualmente restano attivi anche dopo il login Discord.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {roles.map((role) => (
            <label
              key={role.id}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.02] px-2.5 py-1.5 text-[11.5px] text-slate-300 transition hover:border-white/15"
            >
              <input
                type="checkbox"
                checked={roleState[role.id] ?? false}
                disabled={isPending}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setRoleState((prev) => ({ ...prev, [role.id]: checked }));
                  run(
                    () => setUserRole({ userId, roleId: role.id, assign: checked }),
                    `Ruolo ${role.name} ${checked ? "assegnato" : "rimosso"}.`
                  );
                }}
                className="h-3.5 w-3.5 accent-[#2f8dff]"
              />
              {role.name}
            </label>
          ))}
        </div>

        {roles.length > 0 && (
          <div className="mt-4 flex flex-wrap items-end gap-2">
            <Field label="Aggiungi ruolo" htmlFor="add-role" className="min-w-[180px] flex-1">
              <Select id="add-role" value={selectedRole} onChange={(event) => setSelectedRole(event.target.value)}>
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={() => {
                if (!selectedRole) return;
                setRoleState((prev) => ({ ...prev, [selectedRole]: true }));
                run(() => setUserRole({ userId, roleId: selectedRole, assign: true }), "Ruolo assegnato.");
              }}
            >
              Assegna
            </Button>
          </div>
        )}
      </section>

      <section className="glass rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
            <Ban className="h-4 w-4 text-red-400" /> Stato account
          </h2>
          <Badge tone={isSuspended ? "danger" : "success"}>{isSuspended ? "sospeso" : "attivo"}</Badge>
        </div>
        {isSuspended ? (
          <div className="mt-3 space-y-3">
            {suspensionReason && (
              <p className="rounded-lg border border-red-500/20 bg-red-500/[0.05] px-3 py-2 text-[11.5px] text-red-200/80">
                Motivo: {suspensionReason}
              </p>
            )}
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={() =>
                run(() => setUserSuspension({ userId, suspended: false }), "Account riattivato.")
              }
            >
              {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserCheck className="h-3.5 w-3.5" />}
              Riattiva account
            </Button>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <Field label="Motivo della sospensione" htmlFor="suspension-reason">
              <Input
                id="suspension-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                placeholder="Indica il motivo…"
              />
            </Field>
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={isPending}
              onClick={() => {
                if (!window.confirm("Sospendere l'account? Tutte le sessioni verranno revocate.")) return;
                run(
                  () => setUserSuspension({ userId, suspended: true, reason }),
                  "Account sospeso."
                );
              }}
            >
              {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserX className="h-3.5 w-3.5" />}
              Sospendi account
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
