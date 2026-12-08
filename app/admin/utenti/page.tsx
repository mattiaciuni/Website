import Link from "next/link";
import { Download, Search, Users } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Badge, EmptyState, PageHeader } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";
import { Pagination, Table } from "@/components/ui/table";

export const dynamic = "force-dynamic";

const PER_PAGE = 20;

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; verification?: string; role?: string; suspended?: string; page?: string }>;
}) {
  await requirePermission("users.view");
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const q = params.q?.trim() ?? "";
  const verification = ["UNVERIFIED", "VERIFIED", "FAILED", "UNAUTHORIZED"].includes(params.verification ?? "")
    ? params.verification!
    : "";
  const roleKey = params.role ?? "";
  const suspended = params.suspended === "1" ? true : params.suspended === "0" ? false : undefined;

  const where = {
    ...(verification ? { verificationStatus: verification } : {}),
    ...(suspended !== undefined ? { isSuspended: suspended } : {}),
    ...(roleKey ? { roles: { some: { role: { key: roleKey } } } } : {}),
    ...(q
      ? {
          OR: [
            { username: { contains: q } },
            { globalName: { contains: q } },
            { email: { contains: q } },
            { steamHex: { contains: q } },
            { discordId: { contains: q } },
          ],
        }
      : {}),
  };

  const [total, roles, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.role.findMany({ orderBy: { name: "asc" }, select: { key: true, name: true } }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      include: {
        roles: { include: { role: { select: { name: true } } } },
        _count: { select: { whitelistApplications: true, tenderApplications: true, appointments: true } },
      },
    }),
  ]);

  return (
    <div>
      <PageHeader
        eyebrow="Gestione"
        title="Utenti"
        description="Anagrafica completa degli utenti registrati sul portale."
        actions={
          <Link
            href={`/api/admin/export?type=users${verification ? `&verification=${verification}` : ""}`}
            className={buttonClass({ variant: "secondary", size: "sm" })}
          >
            <Download className="h-4 w-4" /> Esporta CSV
          </Link>
        }
      />

      <form className="glass mb-5 flex flex-wrap items-end gap-3 rounded-2xl p-4">
        <label className="min-w-[200px] flex-1">
          <span className="label-base mb-1 block">Cerca</span>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              name="q"
              defaultValue={q}
              placeholder="Username, email, Discord ID, Steam Hex…"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] pl-9 pr-3 text-[12.5px] text-slate-200 placeholder:text-slate-600 focus:border-brand-500/40 focus:outline-none"
            />
          </div>
        </label>
        <label>
          <span className="label-base mb-1 block">Verifica</span>
          <select
            name="verification"
            defaultValue={verification}
            className="h-9 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-[12.5px] text-slate-200 focus:border-brand-500/40 focus:outline-none"
          >
            <option value="">Tutte</option>
            {["UNVERIFIED", "VERIFIED", "FAILED", "UNAUTHORIZED"].map((value) => (
              <option key={value} value={value}>
                {humanStatus(value)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label-base mb-1 block">Ruolo</span>
          <select
            name="role"
            defaultValue={roleKey}
            className="h-9 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-[12.5px] text-slate-200 focus:border-brand-500/40 focus:outline-none"
          >
            <option value="">Tutti</option>
            {roles.map((role) => (
              <option key={role.key} value={role.key}>
                {role.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label-base mb-1 block">Account</span>
          <select
            name="suspended"
            defaultValue={params.suspended ?? ""}
            className="h-9 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-[12.5px] text-slate-200 focus:border-brand-500/40 focus:outline-none"
          >
            <option value="">Tutti</option>
            <option value="0">Attivi</option>
            <option value="1">Sospesi</option>
          </select>
        </label>
        <button type="submit" className={buttonClass({ size: "sm" })}>
          Filtra
        </button>
      </form>

      <p className="mb-3 text-[12px] text-slate-500">{total} utenti trovati.</p>

      {users.length === 0 ? (
        <EmptyState icon={Users} title="Nessun utente trovato" description="Prova a modificare i filtri." />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <th>Utente</th>
                <th>Discord</th>
                <th>Ruoli</th>
                <th>Richieste</th>
                <th>Registrato</th>
                <th>Verifica</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>
                    <p className="font-medium text-slate-200">
                      {user.globalName || user.username}
                      {user.isSuspended && (
                        <span className="ml-1.5 text-[10px] font-medium text-red-400">sospeso</span>
                      )}
                    </p>
                    <p className="text-[10.5px] text-slate-500">{user.email || "email non condivisa"}</p>
                  </td>
                  <td>
                    <p className="text-[11.5px] text-slate-300">@{user.username}</p>
                    <p className="font-mono text-[10px] text-slate-600">{user.discordId}</p>
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {user.roles.slice(0, 3).map((role) => (
                        <Badge key={role.roleId} tone="neutral">
                          {role.role.name}
                        </Badge>
                      ))}
                    </div>
                  </td>
                  <td className="text-[11px] text-slate-400">
                    {user._count.whitelistApplications} whitelist ·{" "}
                    {user._count.tenderApplications} candidature ·{" "}
                    {user._count.appointments} appuntamenti
                  </td>
                  <td className="text-[11.5px] text-slate-400">{formatDate(user.createdAt)}</td>
                  <td>
                    <Badge tone={statusTone(user.verificationStatus)} dot>
                      {humanStatus(user.verificationStatus)}
                    </Badge>
                  </td>
                  <td className="text-right">
                    <Link
                      href={`/admin/utenti/${user.id}`}
                      className="text-[11.5px] font-medium text-brand-400 hover:text-brand-300"
                    >
                      Apri
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination
            page={page}
            totalPages={Math.max(1, Math.ceil(total / PER_PAGE))}
            basePath="/admin/utenti"
            searchParams={{ q, verification, role: roleKey, suspended: params.suspended }}
          />
        </>
      )}
    </div>
  );
}
