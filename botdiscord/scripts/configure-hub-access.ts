import "dotenv/config";
import { db } from "../src/lib/db";

async function main() {
  const [matrix, assistance, roles] = await Promise.all([
    db.ticketPermission.findMany({ where: { canView: true, canViewOthers: true } }),
    db.assistanceConfig.findUnique({ where: { id: "main" } }),
    db.discordRoleSnapshot.findMany(),
  ]);
  const byId = new Map(roles.map((role) => [role.roleId, role]));
  const permissions = new Map<string, Set<string>>();
  function grant(id: string | null | undefined, ...keys: string[]) {
    if (!id || !byId.has(id)) return;
    const current = permissions.get(id) ?? new Set<string>();
    for (const key of keys) current.add(key);
    permissions.set(id, current);
  }
  for (const row of matrix) {
    // Il ruolo commerciale Partner mantiene il flusso storico: non è un ruolo staff.
    if (row.discordRoleId === "1579487311996002325") continue;
    grant(row.discordRoleId, "hub.tickets.view");
    if (row.canClaim) grant(row.discordRoleId, "hub.tickets.claim");
    if (row.canClose) grant(row.discordRoleId, "hub.tickets.close");
  }
  if (assistance) {
    for (const id of [assistance.staffRoleId, ...assistance.staffRoleIds]) grant(id, "hub.assistance.view");
    for (const id of assistance.ownerRoleIds) grant(id, "hub.assistance.view", "hub.convocations.manage", "hub.feedback.view");
  }
  let created = 0;
  for (const [discordRoleId, entries] of permissions) {
    const linked = await db.managementRole.findUnique({ where: { discordRoleId }, select: { id: true } });
    if (linked) continue; // Le modifiche successive del Role Studio prevalgono.
    const role = byId.get(discordRoleId)!;
    if (process.argv.includes("--apply")) {
      await db.managementRole.create({
        data: {
          key: `hub-role-${discordRoleId}`, name: role.name, color: role.color, discordRoleId,
          hierarchyLevel: 0, category: "Riverside Hub", sections: ["hub"], sitePermissions: [...entries], discordPermissions: [],
        },
      });
      created += 1;
    }
    console.log(`${role.name}: ${[...entries].join(", ")}`);
  }
  console.log(`Ruoli creati: ${created}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Configurazione Hub non completata.");
  process.exitCode = 1;
}).finally(() => db.$disconnect());
