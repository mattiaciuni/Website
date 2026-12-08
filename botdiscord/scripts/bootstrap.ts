import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PERMISSIONS } from "../src/lib/permissions";

/**
 * Applica la configurazione iniziale del server Riverside RP:
 * ID ufficiali, ruolo verificato, categoria log, fondatore, associazione
 * gerarchia → ruoli reali e permessi ticket dai ruoli suggeriti.
 * Va eseguito dopo il primo sincronizzazione del bot (snapshot ruoli).
 */
const db = new PrismaClient();

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

async function main(): Promise<void> {
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID mancante in .env");

  await db.discordGuild.upsert({
    where: { discordId: guildId },
    create: {
      discordId: guildId,
      name: process.env.DISCORD_BRAND_NAME ?? "Riverside RP",
      logCategoryId: process.env.LOG_CATEGORY_ID ?? null,
    },
    update: {
      name: process.env.DISCORD_BRAND_NAME ?? "Riverside RP",
      logCategoryId: process.env.LOG_CATEGORY_ID ?? null,
    },
  });

  let verified: string | null = null;
  if (process.env.VERIFIED_ROLE_ID) {
    await db.welcomeConfig.upsert({
      where: { id: "main" },
      create: { id: "main", verifiedRoleId: process.env.VERIFIED_ROLE_ID },
      update: { verifiedRoleId: process.env.VERIFIED_ROLE_ID },
    });
    verified = process.env.VERIFIED_ROLE_ID;
  }

  if (process.env.DISCORD_FOUNDER_ID) {
    const founder = await db.panelUser.updateMany({
      where: { role: "FOUNDER" },
      data: { discordId: process.env.DISCORD_FOUNDER_ID },
    });
    console.log(`fondatore: discordId applicato a ${founder.count} utenti del pannello`);
  }

  const roles = await db.discordRoleSnapshot.findMany();
  console.log(`snapshot ruoli: ${roles.length}`);

  const roleByName = new Map<string, string>();
  for (const role of roles) roleByName.set(normalize(role.name), role.roleId);

  let mapped = 0;
  for (const entry of await db.hierarchyEntry.findMany()) {
    if (entry.discordRoleId) continue;
    const roleId = roleByName.get(normalize(entry.name));
    if (!roleId) continue;
    await db.hierarchyEntry.update({ where: { id: entry.id }, data: { discordRoleId: roleId } });
    mapped += 1;
  }
  console.log(`gerarchia: ${mapped} incarichi associati ai ruoli reali`);

  const hierarchy = await db.hierarchyEntry.findMany();
  const hierarchyByName = new Map<string, string>();
  for (const entry of hierarchy) {
    if (entry.discordRoleId) hierarchyByName.set(normalize(entry.name), entry.discordRoleId);
  }

  const resolve = (name: string): string | null => {
    const key = normalize(name);
    if (!key) return null;
    if (hierarchyByName.has(key)) return hierarchyByName.get(key)!;
    if (roleByName.has(key)) return roleByName.get(key)!;
    for (const [candidate, roleId] of roleByName) {
      if (candidate.length > 4 && (candidate.includes(key) || key.includes(candidate))) return roleId;
    }
    return null;
  };

  let permissions = 0;
  const unmatched = new Set<string>();
  for (const category of await db.ticketCategory.findMany({ include: { permissions: true } })) {
    for (const name of category.suggestedRoleNames) {
      const roleId = resolve(name);
      if (!roleId) {
        unmatched.add(name);
        continue;
      }
      if (category.permissions.some((permission) => permission.discordRoleId === roleId)) continue;
      await db.ticketPermission.create({
        data: {
          categoryId: category.id,
          discordRoleId: roleId,
          label: name,
          canView: true,
          canOpen: true,
          canViewOthers: true,
          canReply: true,
          canClaim: true,
          canClose: true,
          canReopen: true,
          canTranscribe: true,
          canAddParticipants: true,
          canChangePriority: true,
          canArchive: true,
        },
      });
      permissions += 1;
    }
  }
  console.log(`permessi ticket: ${permissions} creati`);
  if (unmatched.size > 0) {
    console.log(`ruoli suggeriti non trovati (${unmatched.size}): ${[...unmatched].join(", ")}`);
  }

  const presets = [
    { key: "owner", name: "Owner", category: "Direzione", level: 100, permissions: PERMISSIONS },
    { key: "staff_manager", name: "Staff Manager", category: "Management", level: 90, permissions: ["discord.dashboard", "discord.staff", "discord.roles.manage", "discord.nickname.manage", "discord.logs.view", "site.users.view", "site.applications.manage", "admin.logs.view"] },
    { key: "whitelist_manager", name: "Responsabile Whitelist", category: "Staff", level: 60, permissions: ["site.users.view", "site.whitelist.view", "site.whitelist.approve", "site.background.view", "discord.roles.manage", "discord.tickets.view"] },
    { key: "streamer_manager", name: "Responsabile Streamer", category: "Staff", level: 60, permissions: ["discord.streamers", "discord.tickets.view", "site.applications.manage", "discord.roles.manage"] },
    { key: "donations_manager", name: "Responsabile Donazioni", category: "Staff", level: 60, permissions: ["discord.tickets.view", "discord.tickets.reply", "discord.donations", "site.users.view"] },
    { key: "ems_manager", name: "Responsabile EMS", category: "Reparti", level: 60, permissions: ["site.applications.manage", "site.appointments.manage", "discord.tickets.view", "discord.tickets.reply"] },
    { key: "lspd_manager", name: "Responsabile LSPD", category: "Reparti", level: 60, permissions: ["site.applications.manage", "site.appointments.manage", "discord.tickets.view", "discord.tickets.reply"] },
    { key: "support_manager", name: "Responsabile Supporto", category: "Staff", level: 50, permissions: ["discord.tickets.view", "discord.tickets.claim", "discord.tickets.close", "discord.tickets.reply", "discord.access", "discord.logs.view"] },
    { key: "faction_manager", name: "Responsabile Fazioni", category: "Staff", level: 50, permissions: ["site.factions.manage", "site.applications.manage", "discord.tickets.view"] },
    { key: "activity_manager", name: "Responsabile Attività", category: "Staff", level: 50, permissions: ["site.activities.manage", "site.applications.manage", "discord.tickets.view"] },
  ];

  for (const preset of presets) {
    const existing = await db.managementRole.findUnique({ where: { key: preset.key } });
    if (existing) {
      await db.managementRole.update({
        where: { key: preset.key },
        data: { name: preset.name, category: preset.category, hierarchyLevel: preset.level },
      });
      continue;
    }
    await db.managementRole.create({
      data: {
        key: preset.key,
        name: preset.name,
        category: preset.category,
        hierarchyLevel: preset.level,
        sitePermissions: preset.permissions,
        system: preset.key === "owner",
      },
    });
  }
  console.log(`ruoli gestionali: ${presets.length} preset`);

  if (process.env.DISCORD_FOUNDER_ID) {
    const founder = await db.panelUser.findFirst({ where: { role: "FOUNDER" } });
    const member = await db.member.upsert({
      where: { discordId: process.env.DISCORD_FOUNDER_ID },
      create: {
        discordId: process.env.DISCORD_FOUNDER_ID,
        discordUsername: founder?.displayName ?? "Founder",
        panelUserId: founder?.id ?? null,
      },
      update: { panelUserId: founder?.id ?? undefined },
    });
    const ownerRole = await db.managementRole.findUnique({ where: { key: "owner" } });
    if (ownerRole) {
      await db.managementAssignment.upsert({
        where: { memberId_roleId: { memberId: member.id, roleId: ownerRole.id } },
        create: { memberId: member.id, roleId: ownerRole.id, source: "SITE", active: true, assignedByTag: "Bootstrap" },
        update: { active: true },
      });
    }
    console.log(`fondatore: profilo centrale ${member.id} con ruolo Owner`);
  }

  // La verifica vive solo nel canale dedicato: il benvenuto non mostra più il pulsante.
  await db.welcomeConfig.updateMany({ where: { id: "main" }, data: { verifyEnabled: false } });

  const supportCategory = await db.ticketCategory.findUnique({ where: { key: "supporto" } });
  if (!supportCategory) {
    await db.ticketCategory.create({
      data: {
        key: "supporto",
        label: "SUPPORTO",
        description: "Richieste inviate dal modulo assistenza Discord.",
        moduleKey: "support",
        position: 1,
        supportRoleIds: [process.env.ASSISTANCE_STAFF_ROLE_ID ?? "1579487312004259894"],
        staffRoleIds: [],
        formFields: [],
        reasons: [],
      },
    });
  }

  const assistance = await db.assistanceConfig.upsert({
    where: { id: "main" },
    create: {
      id: "main",
      enabled: true,
      channelId: process.env.ASSISTANCE_CHANNEL_ID ?? "1579487315074748448",
      destinationChannelId: process.env.ASSISTANCE_DESTINATION_CHANNEL_ID ?? "1579599492477354006",
      staffRoleId: process.env.ASSISTANCE_STAFF_ROLE_ID ?? "1579487312004259894",
      assistanceChannelIds: ["1579487315074748451", "1579487315074748452"],
      calledChannelId: "1579487315074748450",
      adminChannelId: "1579487315322081458",
      ownerChannelId: "1579487315322081459",
      adminRoleIds: [
        "1579487312021291024",
        "1579487312021291023",
        "1579487312021291025",
      ],
      ownerRoleIds: [
        "1579487312029417527",
        "1579487312029417526",
        "1579487312029417529",
      ],
      baseRoleIds: ["1579487311996002326"],
      questions: [
        { key: "icName", label: "Nome e Cognome RP", style: "short", required: true, maxLength: 100 },
        { key: "steamName", label: "Nome Steam", style: "short", required: true, maxLength: 100 },
        { key: "reason", label: "Motivo", style: "long", required: true, maxLength: 1000 },
        { key: "hasClip", label: "Clip si/no", style: "short", required: true, maxLength: 10, placeholder: "Sì / No" },
      ],
    },
    update: {},
  });
  console.log(
    `assistenza: apertura ${assistance.channelId ?? "—"} · destinazione ${assistance.destinationChannelId ?? "—"} · staff ${assistance.staffRoleId ?? "—"}`,
  );

  const verification = await db.verificationConfig.upsert({
    where: { id: "main" },
    create: {
      id: "main",
      enabled: true,
      unverifiedRoleId: process.env.UNVERIFIED_ROLE_ID ?? null,
      verifiedRoleId: process.env.VERIFIED_ROLE_ID ?? null,
      awaitingWhitelistRoleId: process.env.AWAITING_WHITELIST_ROLE_ID ?? null,
      whitelistRoleId: process.env.WHITELIST_ROLE_ID ?? null,
      requirements: { minAccountAgeDays: 0, requireAvatar: false },
    },
    update: {},
  });
  console.log(
    `verifica: UNVERIFIED ${verification.unverifiedRoleId ?? "—"} · VERIFIED ${verification.verifiedRoleId ?? "—"} · ATTESA ${verification.awaitingWhitelistRoleId ?? "—"}`,
  );

  if (process.env.DISCORD_FOUNDER_ID) {
    await db.member
      .update({
        where: { discordId: process.env.DISCORD_FOUNDER_ID },
        data: { verificationStatus: "VERIFIED", verifiedAt: new Date() },
      })
      .catch(() => null);
  }

  const counter = await db.memberCounterConfig.findUnique({ where: { id: "main" } });
  console.log(`contatore: canale ${counter?.channelId ?? "non configurato"} · formato ${counter?.format ?? "—"}`);

  await db.logEntry.create({
    data: {
      eventId: randomUUID(),
      type: "SYSTEM",
      module: "configuration",
      action: "Bootstrap configurazione",
      description: `Configurazione iniziale applicata: ruolo verificato ${verified ?? "—"}, ${mapped} incarichi associati, ${permissions} permessi ticket creati.`,
      meta: { verified, mapped, permissions, unmatched: [...unmatched] },
    },
  });
}

main()
  .catch((error) => {
    console.error("bootstrap fallito:", error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
