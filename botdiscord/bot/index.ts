import "dotenv/config";
import { Client, Events, GatewayIntentBits, Partials } from "discord.js";
import { db } from "../src/lib/db";
import { writeLog } from "../src/server/bot/logger";
import { errorText } from "../src/server/bot/ui";
import { handleHub } from "../src/server/bot/hub";
import { handleWhitelistDiscord } from "../src/server/bot/whitelist-panel";
import { handleFdo } from "../src/server/bot/fdo";
import { handleCommunityPanel } from "../src/server/bot/community-panels";
import { handleMemberUpdate } from "../src/server/bot/nicknames";
import { isStaffRoleChange, logRoleChanges } from "../src/server/bot/roles";
import { handleMemberAdd, handleMemberRemove, handleVerifyButton } from "../src/server/bot/welcome";
import { handleJoinVerification, handleLeaveVerification } from "../src/server/bot/verification";
import { handleAccessNext, handleAccessStart, handleAccessModalSubmit, guardManualRoleGrant, evaluateAccessRevocation } from "../src/server/bot/access";
import { getStreamConfig, getGuild, invalidateConfigCache } from "../src/server/bot/config";
import { pollStreams } from "../src/server/bot/streamers";
import { updateMemberCounter, counterIntervalSeconds } from "../src/server/bot/member-counter";
import { syncDiscordAssetsSafe } from "../src/server/bot/assets";
import { ensureLogChannelsSafe } from "../src/server/bot/log-setup";
import { ensureAccessRole } from "../src/server/bot/access";
import {
  handleBanAdd,
  handleBanRemove,
  handleMemberRemoveModeration,
  handleTimeoutChange,
} from "../src/server/bot/moderation";
import {
  handleCategorySelect,
  handleReasonSelect,
  handleTicketModal,
  handleTicketModalSubmit,
  handleTicketButton,
  handleTicketSelect,
  noteTicketActivity,
} from "../src/server/bot/tickets";
import { handleSlashCommand, processCommandQueue, registerCommands } from "../src/server/bot/commands";
import { enforceReadonlyChannel } from "../src/server/bot/channel-guard";
import { handleStaffReviewModal, handleStaffReviewSelect } from "../src/server/bot/staff-reviews";
import { handleBandoButton, handleBandoModal, handleBandoNext, handleBandoSelect, startBando } from "../src/server/bot/bandi";
import {
  handleAppointmentButton,
  handleAppointmentModal,
  handleAppointmentSelect,
} from "../src/server/bot/appointments";
import {
  handleAssistanceButton,
  handleAssistanceModalSubmit,
  handleAssistanceModalSubmitById,
  handleAssistanceOpen,
} from "../src/server/bot/assistance";

const token: string = process.env.DISCORD_TOKEN ?? "";
const guildId: string = process.env.DISCORD_GUILD_ID ?? "";

if (!token) {
  console.error("[bot] DISCORD_TOKEN non configurato: impostalo nel file .env");
  process.exit(1);
}
if (!guildId) {
  console.error("[bot] DISCORD_GUILD_ID non configurato: impostalo nel file .env");
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildModeration,
  ],
  partials: [Partials.Channel, Partials.GuildMember, Partials.Message, Partials.User],
});

const startedAt = new Date();

async function heartbeat(): Promise<void> {
  try {
    const guild = client.guilds.cache.get(guildId);
    await db.discordGuild.upsert({
      where: { discordId: guildId },
      create: {
        discordId: guildId,
        name: guild?.name ?? "Riverside RP",
        memberCount: guild?.memberCount ?? 0,
        botOnline: client.isReady(),
        latencyMs: client.ws.ping,
        botVersion: "1.0.0",
        startedAt,
        lastHeartbeat: new Date(),
      },
      update: {
        name: guild?.name ?? undefined,
        memberCount: guild?.memberCount ?? 0,
        botOnline: client.isReady(),
        latencyMs: client.ws.ping,
        lastHeartbeat: new Date(),
      },
    });
  } catch (error) {
    console.error("[bot] heartbeat fallito", error);
  }
}

async function streamLoop(): Promise<void> {
  while (true) {
    let delay = 120;
    try {
      const config = await getStreamConfig();
      delay = Math.max(config.pollInterval, 30);
      await pollStreams(client);
    } catch (error) {
      console.error("[bot] polling streamer fallito", error);
    }
    await new Promise((resolve) => setTimeout(resolve, delay * 1000));
  }
}

async function counterLoop(): Promise<void> {
  while (true) {
    try {
      await updateMemberCounter(client);
    } catch (error) {
      console.error("[bot] contatore membri", error);
    }
    const interval = await counterIntervalSeconds();
    await new Promise((resolve) => setTimeout(resolve, interval * 1000));
  }
}

async function assetsLoop(): Promise<void> {
  while (true) {
    await new Promise((resolve) => setTimeout(resolve, 10 * 60 * 1000));
    await syncDiscordAssetsSafe(client);
  }
}

async function queueLoop(): Promise<void> {
  while (true) {
    try {
      await processCommandQueue(client);
    } catch (error) {
      console.error("[bot] coda comandi fallita", error);
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}

client.once(Events.ClientReady, async (ready) => {
  console.log(`[bot] connesso come ${ready.user.tag}`);
  try {
    const guild = await client.guilds.fetch(guildId);
    await db.discordGuild.upsert({
      where: { discordId: guildId },
      create: {
        discordId: guildId,
        name: guild.name,
        memberCount: guild.memberCount,
        botOnline: true,
        latencyMs: client.ws.ping,
        botVersion: "1.0.0",
        startedAt,
        lastHeartbeat: new Date(),
      },
      update: { name: guild.name, botOnline: true, startedAt, lastHeartbeat: new Date() },
    });
    await registerCommands(client);
    await syncDiscordAssetsSafe(client);
    await ensureLogChannelsSafe(client);
    try {
      const accessConfig = await db.accessFormConfig.findUnique({ where: { id: "main" } });
      if (accessConfig?.enabled && !accessConfig.grantedRoleId) await ensureAccessRole(client);
    } catch (error) {
      console.warn("[bot] ruolo accesso non creato:", error);
    }
    void counterLoop();
    void assetsLoop();
    await writeLog(client, {
      type: "SYSTEM",
      module: "bot",
      action: "Bot avviato",
      description: `Bot connesso come ${ready.user.tag} nel server ${guild.name}.`,
    });
  } catch (error) {
    console.error("[bot] inizializzazione fallita", error);
    await writeLog(client, {
      type: "SYSTEM",
      module: "bot",
      action: "Errore avvio",
      description: error instanceof Error ? error.message : String(error),
    });
  }
  setInterval(heartbeat, 15_000);
  void heartbeat();
  void streamLoop();
  void queueLoop();
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if ((interaction.isButton() || interaction.isModalSubmit()) && interaction.customId.startsWith("community:")) {
      await handleCommunityPanel(interaction);
      return;
    }
    if ((interaction.isButton() || interaction.isModalSubmit()) && interaction.customId.startsWith("fdo:")) {
      await handleFdo(interaction);
      return;
    }
    if ((interaction.isButton() || interaction.isModalSubmit()) && interaction.customId.startsWith("wl:")) {
      await handleWhitelistDiscord(interaction);
      return;
    }
    if ((interaction.isButton() || interaction.isStringSelectMenu() || interaction.isModalSubmit())
      && interaction.customId.startsWith("rhub:")) {
      await handleHub(interaction);
      return;
    }
    if (interaction.isChatInputCommand()) {
      await handleSlashCommand(interaction);
      return;
    }

    if (interaction.isButton()) {
      if (interaction.customId === "welcome:verify") {
        await handleVerifyButton(interaction);
        return;
      }
      if (interaction.customId === "access:start") {
        await handleAccessStart(interaction);
        return;
      }
      if (interaction.customId.startsWith("access:next:")) {
        await handleAccessNext(interaction);
        return;
      }
      if (interaction.customId === "assistance:open") {
        await handleAssistanceOpen(interaction);
        return;
      }
      if (interaction.customId.startsWith("assistance:")) {
        await handleAssistanceButton(interaction);
        return;
      }
      if (interaction.customId.startsWith("appointment:confirm:") || interaction.customId.startsWith("appointment:cancel:")) {
        await handleAppointmentButton(interaction);
        return;
      }
      if (interaction.customId.startsWith("bando:start:")) {
        await startBando(interaction, interaction.customId.slice("bando:start:".length));
        return;
      }
      if (interaction.customId.startsWith("bando:next:")) {
        await handleBandoNext(interaction);
        return;
      }
      if (interaction.customId.startsWith("bando:approve:") || interaction.customId.startsWith("bando:reject:")) {
        await handleBandoButton(interaction);
        return;
      }
      if (interaction.customId.startsWith("ticket:")) {
        await handleTicketButton(interaction);
      }
      return;
    }

    if (interaction.isStringSelectMenu()) {
      if (interaction.customId === "appointment:open") {
        await handleAppointmentSelect(interaction);
        return;
      }
      if (interaction.customId === "bando:open") {
        await handleBandoSelect(interaction);
        return;
      }
      if (interaction.customId === "staffreview:pick") {
        await handleStaffReviewSelect(interaction);
        return;
      }
      if (interaction.customId === "ticket:open") {
        await handleCategorySelect(interaction);
        return;
      }
      if (interaction.customId.startsWith("ticket:reason:")) {
        await handleReasonSelect(interaction);
        return;
      }
      if (interaction.customId.startsWith("ticket:")) {
        await handleTicketSelect(interaction);
      }
      return;
    }

    if (interaction.isModalSubmit()) {
      if (interaction.customId.startsWith("appointment:modal:")) {
        await handleAppointmentModal(interaction);
        return;
      }
      if (interaction.customId.startsWith("bando:modal:")) {
        await handleBandoModal(interaction);
        return;
      }
      if (interaction.customId.startsWith("staffreview:modal:")) {
        await handleStaffReviewModal(interaction);
        return;
      }
      if (interaction.customId.startsWith("access:modal:")) {
        await handleAccessModalSubmit(interaction);
        return;
      }
      if (interaction.customId === "assistance:submit") {
        await handleAssistanceModalSubmit(interaction);
        return;
      }
      if (interaction.customId.startsWith("assistance:infomodal:") || interaction.customId.startsWith("assistance:closemodal:")) {
        await handleAssistanceModalSubmitById(interaction);
        return;
      }
      if (interaction.customId.startsWith("ticket:modal:")) {
        await handleTicketModal(interaction);
        return;
      }
      if (interaction.customId.startsWith("ticket:")) {
        await handleTicketModalSubmit(interaction);
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Interazioni scadute o messaggi già eliminati sono eventi attesi (l'utente
    // ha chiuso il ticket o ha cliccato troppo tardi): non sono guasti del bot.
    if (/unknown message|unknown channel|unknown interaction/i.test(message)) {
      console.warn(`[bot] interazione scaduta/rimossa: ${message}`);
      return;
    }
    console.error("[bot] errore interazione", error);
    await writeLog(client, {
      type: "SYSTEM",
      module: "interactions",
      action: "Errore gestione interazione",
      description: `Interazione ${interaction.type} fallita: ${message}`,
      actorId: interaction.user.id,
      actorTag: interaction.user.tag,
    });
    if (interaction.isRepliable() && !interaction.replied) {
      const content = errorText(`Errore: ${message}`);
      if (interaction.deferred && interaction.ephemeral) {
        await interaction.editReply({ content }).catch(() => null);
      } else if (!interaction.deferred) {
        await interaction.reply({ content, ephemeral: true }).catch(() => null);
      }
    }
  }
});

client.on(Events.GuildMemberAdd, (member) => {
  void (async () => {
    // Prima il flusso verifica (UNVERIFIED o ripristino), poi il benvenuto grafico.
    await handleJoinVerification(client, member).catch((error) => console.error("[bot] verifica ingresso", error));
    await handleMemberAdd(client, member).catch((error) => console.error("[bot] benvenuto", error));
  })();
});

client.on(Events.GuildMemberRemove, async (member) => {
  const roleIds = [...member.roles.cache.keys()].filter((roleId) => roleId !== member.guild.id);
  await handleLeaveVerification(client, {
    id: member.id,
    tag: member.user?.tag ?? member.id,
    roleIds,
  }).catch((error) => console.error("[bot] salvataggio ruoli uscita", error));
  await handleMemberRemove(client, member);
  if (member.guild) await handleMemberRemoveModeration(client, member.guild, member);
});

client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
  try {
    const before = new Set(oldMember.roles?.cache.keys() ?? []);
    const after = new Set(newMember.roles.cache.keys());
    const added = [...after].filter((id) => !before.has(id));
    const removed = [...before].filter((id) => !after.has(id));

    await handleMemberUpdate(client, oldMember, newMember);
    const trusted = added.length > 0 ? await isStaffRoleChange(newMember) : false;
    if (added.length > 0 || removed.length > 0) await logRoleChanges(client, newMember, added, removed, trusted);
    if (added.length > 0) await guardManualRoleGrant(client, newMember, added, trusted);
    if (removed.length > 0) await evaluateAccessRevocation(client, newMember, removed);
    await handleTimeoutChange(client, oldMember, newMember);
  } catch (error) {
    console.error("[bot] errore member update", error);
  }
});

client.on(Events.MessageCreate, (message) => {
  if (message.author.bot) {
    void enforceReadonlyChannel(message);
    return;
  }
  if (message.channelId) {
    void noteTicketActivity(message.channelId);
    void enforceReadonlyChannel(message);
  }
});

client.on(Events.GuildBanAdd, (ban) => {
  void handleBanAdd(client, ban.guild, ban.user);
});

client.on(Events.GuildBanRemove, (ban) => {
  void handleBanRemove(client, ban.guild, ban.user);
});

client.on(Events.Error, (error) => {
  console.error("[bot] errore client", error);
  void writeLog(client, {
    type: "SYSTEM",
    module: "bot",
    action: "Errore client Discord",
    description: error.message,
  });
});

client.on(Events.ShardDisconnect, (event) => {
  void writeLog(client, {
    type: "SYSTEM",
    module: "bot",
    action: "Disconnessione",
    description: `Shard disconnessa (codice ${event.code}).`,
  });
});

process.on("unhandledRejection", (reason) => {
  console.error("[bot] unhandledRejection", reason);
  void writeLog(client, {
    type: "SYSTEM",
    module: "bot",
    action: "Errore non gestito",
    description: reason instanceof Error ? reason.message : String(reason),
  });
});

async function shutdown(signal: string): Promise<void> {
  console.log(`[bot] ricevuto ${signal}, chiusura in corso`);
  await db.discordGuild
    .updateMany({ where: { discordId: guildId }, data: { botOnline: false } })
    .catch(() => null);
  await writeLog(client, {
    type: "SYSTEM",
    module: "bot",
    action: "Bot arrestato",
    description: `Arresto richiesto (${signal}).`,
  }).catch(() => null);
  await client.destroy();
  await db.$disconnect().catch(() => null);
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

client.login(token).catch(async (error) => {
  console.error("[bot] login fallito", error);
  await writeLog(null, {
    type: "SYSTEM",
    module: "bot",
    action: "Login fallito",
    description: error instanceof Error ? error.message : String(error),
  }).catch(() => null);
  process.exit(1);
});

// Riferimenti usati solo per tipizzazione/strumentazione.
void getGuild;
void invalidateConfigCache;
