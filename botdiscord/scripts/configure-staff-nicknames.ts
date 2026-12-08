import "dotenv/config";
import { db } from "../src/lib/db";

const EXTRA_STAFF = [
  "1579487312012644370", // Gestore Team AC
  "1579607994876960818", // Responsabile Moderatori
  "1579487312004259898", // Responsabile Whitelist
];
const smallCaps = Array.from("ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ");

function rolePrefix(label: string) {
  const normal = label.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return `[${normal.replace(/[a-z]/g, (letter) => smallCaps[letter.charCodeAt(0) - 97])}]`;
}

async function main() {
  const hierarchy = await db.hierarchyEntry.findMany({ where: { discordRoleId: { not: null } }, select: { discordRoleId: true } });
  const ids = [...new Set([...hierarchy.flatMap((entry) => entry.discordRoleId ?? []), ...EXTRA_STAFF])];
  const roles = await db.discordRoleSnapshot.findMany({ where: { roleId: { in: ids }, managed: false }, orderBy: { position: "desc" } });
  if (!roles.some((role) => role.name === "Helper")) throw new Error("Ruoli staff non sincronizzati.");
  const rules = roles.map((role) => {
    const label = role.name === "Staff di Riverside" ? "Staff" : role.name.split(/[|｜]/).at(-1)!.trim();
    return {
      label, roleId: role.roleId, prefix: rolePrefix(label), priority: role.position,
      exceptionsRoleIds: [], restoreOnRemoval: true, enabled: true,
    };
  });
  await db.$transaction([
    db.nicknameRule.createMany({ data: rules, skipDuplicates: true }),
    db.moduleConfig.upsert({ where: { key: "nicknames" }, create: { key: "nicknames", enabled: true }, update: { enabled: true } }),
  ]);
  console.log(JSON.stringify({ rules: rules.length, helper: rules.find((rule) => rule.label === "Helper")?.prefix }));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Configurazione nickname staff non riuscita.");
  process.exitCode = 1;
}).finally(() => db.$disconnect());
