"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save, Shield } from "lucide-react";
import { Alert, Badge } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { toggleRolePermission, updateRoleDiscordMapping } from "@/app/actions/admin-content";

export type RoleItem = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  discordRoleId: string | null;
  userCount: number;
  permissionIds: string[];
};

export type PermissionItem = {
  id: string;
  key: string;
  label: string;
  group: string;
};

export function RolesMatrix({
  roles,
  permissions,
}: {
  roles: RoleItem[];
  permissions: PermissionItem[];
}) {
  const router = useRouter();
  const [assigned, setAssigned] = useState<Set<string>>(
    () => new Set(roles.flatMap((role) => role.permissionIds.map((id) => `${role.id}:${id}`)))
  );
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const groups = useMemo(() => {
    const map = new Map<string, PermissionItem[]>();
    for (const permission of permissions) {
      const list = map.get(permission.group) ?? [];
      list.push(permission);
      map.set(permission.group, list);
    }
    return Array.from(map.entries());
  }, [permissions]);

  function toggle(roleId: string, permissionId: string, enabled: boolean) {
    const key = `${roleId}:${permissionId}`;
    setError(null);
    setPendingKey(key);
    startTransition(async () => {
      try {
        const result = await toggleRolePermission({ roleId, permissionId, enabled });
        if (!result.ok) {
          setError(result.error ?? "Operazione non riuscita.");
          return;
        }
        setAssigned((prev) => {
          const next = new Set(prev);
          if (enabled) next.add(key);
          else next.delete(key);
          return next;
        });
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Operazione non riuscita.");
      } finally {
        setPendingKey(null);
      }
    });
  }

  return (
    <section className="glass rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-[14.5px] font-semibold text-white">
            <Shield className="h-4 w-4 text-brand-400" /> Matrice permessi
          </h2>
          <p className="mt-0.5 text-[11.5px] text-slate-500">
            Le modifiche hanno effetto immediato e vengono registrate nel registro operazioni.
          </p>
        </div>
        {isPending && (
          <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <Loader2 className="h-3 w-3 animate-spin" /> salvataggio…
          </span>
        )}
      </div>

      {error && (
        <Alert tone="danger" className="mt-4">
          {error}
        </Alert>
      )}

      <div className="mt-4 overflow-x-auto rounded-xl border border-white/[0.07]">
        <table className="w-full border-collapse text-[11.5px]">
          <thead>
            <tr className="border-b border-white/[0.07] bg-white/[0.02]">
              <th className="sticky left-0 z-10 min-w-[190px] bg-[#0d1016] px-3 py-2 text-left font-semibold text-slate-300">
                Permesso
              </th>
              {roles.map((role) => (
                <th key={role.id} className="min-w-[110px] px-2 py-2 text-center font-semibold text-slate-400">
                  <span className="block">{role.name}</span>
                  <span className="mt-0.5 block text-[9.5px] font-normal text-slate-600">
                    {role.userCount} utenti
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map(([group, items]) => (
              <Fragment key={`group-${group}`}>
                <tr className="bg-white/[0.025]">
                  <td
                    colSpan={roles.length + 1}
                    className="sticky left-0 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-300/80"
                  >
                    {group}
                  </td>
                </tr>
                {items.map((permission) => (
                  <tr key={permission.id} className="border-t border-white/[0.04] hover:bg-white/[0.02]">
                    <td className="sticky left-0 z-10 bg-[#0d1016] px-3 py-1.5 text-slate-300">
                      <span className="block">{permission.label}</span>
                      <span className="block font-mono text-[9.5px] text-slate-600">
                        {permission.key}
                      </span>
                    </td>
                    {roles.map((role) => {
                      const key = `${role.id}:${permission.id}`;
                      const checked = assigned.has(key);
                      const isFounderLocked = role.key === "FOUNDER";
                      return (
                        <td key={role.id} className="px-2 py-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={isPending || (isFounderLocked && checked)}
                            onChange={(event) => toggle(role.id, permission.id, event.target.checked)}
                            title={
                              isFounderLocked
                                ? "Il Founder mantiene sempre tutti i permessi"
                                : `${role.name} · ${permission.label}`
                            }
                            className="h-3.5 w-3.5 accent-[#2f8dff] disabled:opacity-40"
                          />
                          {pendingKey === key && (
                            <Loader2 className="ml-1 inline h-2.5 w-2.5 animate-spin text-brand-300" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function DiscordRoleMapping({ roles }: { roles: RoleItem[] }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(roles.map((role) => [role.id, role.discordRoleId ?? ""]))
  );
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function save(roleId: string) {
    setError(null);
    setNotice(null);
    setSavingId(roleId);
    startTransition(async () => {
      try {
        const result = await updateRoleDiscordMapping({
          roleId,
          discordRoleId: values[roleId] ?? "",
        });
        if (!result.ok) {
          setError(result.error ?? "Salvataggio non riuscito.");
          return;
        }
        setNotice("Mappatura Discord aggiornata.");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Salvataggio non riuscito.");
      } finally {
        setSavingId(null);
      }
    });
  }

  return (
    <section className="glass rounded-2xl p-5">
      <h2 className="text-[14px] font-semibold text-white">Mappatura ruoli Discord</h2>
      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
        Inserisci l&apos;ID del ruolo Discord: al login il ruolo del portale viene assegnato
        automaticamente agli utenti che possiedono quel ruolo sul server.
      </p>

      {error && (
        <Alert tone="danger" className="mt-3">
          {error}
        </Alert>
      )}
      {notice && (
        <Alert tone="success" className="mt-3">
          {notice}
        </Alert>
      )}

      <ul className="mt-4 space-y-2">
        {roles.map((role) => (
          <li
            key={role.id}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2"
          >
            <div className="min-w-[140px] flex-1">
              <p className="text-[12px] font-medium text-slate-200">
                {role.name} {role.isSystem && <Badge tone="neutral">sistema</Badge>}
              </p>
              <p className="font-mono text-[9.5px] text-slate-600">{role.key}</p>
            </div>
            <Input
              value={values[role.id] ?? ""}
              onChange={(event) =>
                setValues((prev) => ({ ...prev, [role.id]: event.target.value.trim() }))
              }
              placeholder="ID ruolo Discord"
              className="h-8 max-w-[190px] font-mono text-[11px]"
              maxLength={40}
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={isPending}
              onClick={() => save(role.id)}
            >
              {savingId === role.id ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Salva
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
