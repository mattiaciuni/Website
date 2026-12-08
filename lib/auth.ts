import "server-only";

import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { config } from "@/lib/config";

export const SESSION_COOKIE = "rsrp_session";
const SESSION_DAYS = 30;

const userInclude = {
  roles: {
    include: {
      role: {
        include: {
          permissions: { include: { permission: true } },
        },
      },
    },
  },
} satisfies Prisma.UserInclude;

export type AuthUser = Prisma.UserGetPayload<{ include: typeof userInclude }> & {
  permissions: string[];
  roleKeys: string[];
  roleNames: string[];
  isAdmin: boolean;
};

function hydrate(raw: Prisma.UserGetPayload<{ include: typeof userInclude }>): AuthUser {
  const permissions = Array.from(
    new Set(raw.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.key)))
  ).sort();
  const roleKeys = raw.roles.map((r) => r.role.key);
  return {
    ...raw,
    permissions,
    roleKeys,
    roleNames: raw.roles.map((r) => r.role.name),
    isAdmin: permissions.some((p) => p !== "dashboard.view"),
  };
}

export function hashToken(token: string) {
  return createHash("sha256").update(token + (config.sessionSecret || "rsrp")).digest("hex");
}

export async function clientMeta() {
  try {
    const h = await headers();
    const forwarded = h.get("x-forwarded-for");
    return {
      ip: forwarded?.split(",")[0]?.trim() || h.get("x-real-ip") || null,
      userAgent: h.get("user-agent")?.slice(0, 250) || null,
    };
  } catch {
    return { ip: null, userAgent: null };
  }
}

export async function createSession(userId: string) {
  const token = randomBytes(48).toString("hex");
  const meta = await clientMeta();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt,
      ip: meta.ip,
      userAgent: meta.userAgent,
    },
  });

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.isProd,
    path: "/",
    expires: expiresAt,
  });
  return token;
}

export async function destroySession() {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    if (token) {
      await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
    }
    store.delete(SESSION_COOKIE);
  } catch {
    /* noop */
  }
}

export const getSessionUser = cache(async (): Promise<AuthUser | null> => {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    if (!token) return null;

    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: { include: userInclude } },
    });

    if (!session) return null;
    if (session.expiresAt.getTime() < Date.now()) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => null);
      return null;
    }
    if (session.user.isSuspended) return hydrate(session.user);

    // aggiorna lastUsed con parsimonia
    if (Date.now() - session.lastUsedAt.getTime() > 60 * 60 * 1000) {
      await prisma.session
        .update({ where: { id: session.id }, data: { lastUsedAt: new Date() } })
        .catch(() => null);
    }

    return hydrate(session.user);
  } catch {
    return null;
  }
});

export async function requireUser(nextPath = "/dashboard"): Promise<AuthUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  if (user.isSuspended) redirect("/sospeso");
  return user;
}

export function hasPermission(user: AuthUser | null, permission: string) {
  return Boolean(user?.permissions.includes(permission));
}

export function hasAnyPermission(user: AuthUser | null, permissions: string[]) {
  return permissions.some((p) => hasPermission(user, p));
}

export async function requirePermission(permission: string): Promise<AuthUser> {
  const user = await requireUser("/admin");
  if (!hasPermission(user, permission)) redirect("/admin?errore=permessi");
  return user;
}

/** Per le server action: lancia un errore gestibile senza redirect. */
export async function assertPermission(permission: string): Promise<AuthUser> {
  const user = await getSessionUser();
  if (!user) throw new Error("Sessione scaduta. Effettua nuovamente il login.");
  if (user.isSuspended) throw new Error("Account sospeso dal portale.");
  if (!hasPermission(user, permission)) throw new Error("Non hai i permessi per questa operazione.");
  return user;
}

export async function assertUser(): Promise<AuthUser> {
  const user = await getSessionUser();
  if (!user) throw new Error("Sessione scaduta. Effettua nuovamente il login.");
  if (user.isSuspended) throw new Error("Account sospeso dal portale.");
  return user;
}

export async function touchLogin(userId: string) {
  await prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
}

/**
 * Sincronizza i ruoli del portale: USER sempre presente, FOUNDER per gli ID
 * configurati, ruoli collegati a un Discord role. Non rimuove assegnazioni
 * manuali (ruoli senza discordRoleId).
 */
export async function syncUserRoles(userId: string, discordId: string, discordRoleIds: string[] = []) {
  const keys = new Set<string>(["USER"]);
  if (config.discord.founderIds.includes(discordId)) keys.add("FOUNDER");

  if (discordRoleIds.length > 0) {
    const mapped = await prisma.role.findMany({
      where: { discordRoleId: { in: discordRoleIds } },
      select: { key: true },
    });
    mapped.forEach((r) => keys.add(r.key));
  }

  const roles = await prisma.role.findMany({ where: { key: { in: Array.from(keys) } } });
  for (const role of roles) {
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId, roleId: role.id } },
      update: {},
      create: { userId, roleId: role.id, assignedBy: "system" },
    });
  }
}

export function safeNextPath(value: string | null | undefined, fallback = "/dashboard") {
  if (!value) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  return value;
}

export function isFounderConfigured(discordId: string) {
  return config.discord.founderIds.includes(discordId);
}
