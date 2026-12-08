import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { hasPermission, ROLE_PERMISSIONS, type PanelRole } from "./permissions";
import { hashPassword, verifyPassword } from "./password";

export { hashPassword, verifyPassword };

const COOKIE_NAME = "riverside_session";
const SESSION_DAYS = 7;

function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("AUTH_SECRET mancante o troppo corto (minimo 16 caratteri).");
  }
  return secret;
}

function hashToken(token: string): string {
  return createHash("sha256").update(`${token}:${authSecret()}`).digest("hex");
}

export type SessionUser = {
  id: string;
  email: string;
  displayName: string;
  role: PanelRole;
  discordId: string | null;
  memberId: string | null;
  permissions: string[];
  managementRoles: { id: string; name: string }[];
};

/** Calcola i permessi effettivi: ruolo base + ruoli gestionali ereditati + eccezioni. */
export async function effectivePermissions(
  role: PanelRole,
  roleIds: string[],
  overrides: { permission: string; effect: "ALLOW" | "DENY" }[],
): Promise<string[]> {
  const permissions = new Set<string>(ROLE_PERMISSIONS[role] ?? []);
  if (roleIds.length > 0) {
    const roles = await db.managementRole.findMany({ where: { active: true } });
    const byId = new Map(roles.map((item) => [item.id, item]));
    const addWithParents = (roleId: string, depth: number): void => {
      if (depth > 5) return;
      const found = byId.get(roleId);
      if (!found) return;
      for (const permission of found.sitePermissions) permissions.add(permission);
      if (found.parentRoleId) addWithParents(found.parentRoleId, depth + 1);
    };
    for (const roleId of roleIds) addWithParents(roleId, 0);
  }
  for (const override of overrides) {
    if (override.effect === "ALLOW") permissions.add(override.permission);
    else permissions.delete(override.permission);
  }
  return [...permissions];
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.panelSession.create({ data: { tokenHash: hashToken(token), userId, expiresAt } });
  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (token) {
    await db.panelSession.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  store.delete(COOKIE_NAME);
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  const session = await db.panelSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      user: {
        include: {
          member: {
            include: {
              assignments: { where: { active: true }, include: { role: true } },
              overrides: true,
            },
          },
        },
      },
    },
  });
  if (!session || session.expiresAt < new Date() || !session.user.active) return null;

  const user = session.user;
  const role = user.role as PanelRole;
  const member = user.member;
  const roleIds = member?.assignments.map((assignment) => assignment.roleId) ?? [];
  const overrides = (member?.overrides ?? []).map((override) => ({
    permission: override.permission,
    effect: override.effect as "ALLOW" | "DENY",
  }));
  const permissions = await effectivePermissions(role, roleIds, overrides);

  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role,
    discordId: user.discordId,
    memberId: member?.id ?? null,
    permissions,
    managementRoles: (member?.assignments ?? []).map((assignment) => ({
      id: assignment.role.id,
      name: assignment.role.name,
    })),
  };
}

/** Per le pagine: reindirizza al login se non autenticato o senza permesso. */
export async function requireUser(permission?: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (permission && !hasPermission(user.permissions, permission)) redirect("/admin?denied=1");
  return user;
}

/** Per le server action: verifica il permesso nel backend e interrompe l'operazione. */
export async function assertPermission(permission: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Sessione scaduta: effettua di nuovo il login.");
  if (!hasPermission(user.permissions, permission)) throw new Error("Permesso negato per questa operazione.");
  return user;
}

/** L'utente non può concedere permessi che lui stesso non possiede. */
export function canGrant(actor: SessionUser, permission: string): boolean {
  return hasPermission(actor.permissions, permission);
}
