import {
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SectionBuilder,
  ThumbnailBuilder,
  type ButtonInteraction,
  type Client,
  type GuildMember,
  type PartialGuildMember,
  type TextChannel,
} from "discord.js";
import { brandName, getWelcomeConfig, isModuleEnabled } from "./config";
import { writeLog, withRetry } from "./logger";
import { upsertMemberFromDiscord } from "./members";
import { runAutomations } from "./automations";
import { appendFooter, buttonRow, heading, separator, text, v2Message } from "./ui";

/** Trova il canale di verifica (env, oppure canale il cui nome contiene "verifica"). */
function resolveVerificationChannel(member: GuildMember): TextChannel | null {
  const envId = process.env.DISCORD_VERIFICATION_CHANNEL_ID;
  const channels = member.guild.channels.cache;
  const candidate = envId
    ? channels.get(envId)
    : channels.find(
        (channel) =>
          channel.isTextBased() &&
          !channel.isDMBased() &&
          (channel.name.includes("ᴠᴇʀɪꜰɪᴄᴀ") || /verifica/i.test(channel.name)),
      );
  return candidate && candidate.isTextBased() && !candidate.isDMBased() ? (candidate as TextChannel) : null;
}

/**
 * Invia (o re-invia) il benvenuto Components V2: testo a sinistra, avatar
 * dell'utente a destra nella section, poi istruzioni e pulsanti.
 */
export async function deliverWelcomeMessage(client: Client, member: GuildMember): Promise<string | null> {
  const config = await getWelcomeConfig();
  if (!config.enabled || !config.channelId) return null;

  const channel = await member.guild.channels.fetch(config.channelId).catch(() => null);
  if (!channel?.isTextBased() || channel.isDMBased()) return null;

  const verification = resolveVerificationChannel(member);
  const displayName = member.displayName || member.user.username;
  const avatarUrl = member.user.displayAvatarURL({ size: 256, extension: "png" });

  const container = new ContainerBuilder();

  const intro = [`Ciao <@${member.id}>, benvenuto nel server di **${brandName()}**!`];
  if (config.message) intro.push(config.message);
  if (config.showMemberCount) intro.push(`Sei il membro **#${member.guild.memberCount ?? "—"}**.`);

  const section = new SectionBuilder().addTextDisplayComponents(
    heading("Benvenuto!"),
    text(intro.join("\n")),
  );
  if (config.showAvatar) {
    section.setThumbnailAccessory(new ThumbnailBuilder().setURL(avatarUrl));
  }
  container.addSectionComponents(section);

  container.addSeparatorComponents(separator());
  container.addTextDisplayComponents(heading("Come iniziare"));

  const steps = [
    verification
      ? `**1.** Vai in ${verification} e premi **Verificati**.`
      : "**1.** Vai nel canale **verifica** e premi **Verificati**.",
    "**2.** Richiedi la whitelist dal portale [riversiderp.com/whitelist](https://riversiderp.com/whitelist).",
  ];
  if (config.rulesChannelId) steps.push(`**3.** Leggi il <#${config.rulesChannelId}> per conoscere le regole.`);
  container.addTextDisplayComponents(text(steps.join("\n")));

  const buttons: ButtonBuilder[] = [];
  if (verification) {
    buttons.push(
      new ButtonBuilder()
        .setLabel("Verifica account")
        .setEmoji("✅")
        .setStyle(ButtonStyle.Link)
        .setURL(`https://discord.com/channels/${member.guild.id}/${verification.id}`),
    );
  }
  if (config.rulesChannelId) {
    buttons.push(
      new ButtonBuilder()
        .setLabel("Regolamento")
        .setEmoji("📜")
        .setStyle(ButtonStyle.Link)
        .setURL(`https://discord.com/channels/${member.guild.id}/${config.rulesChannelId}`),
    );
  }
  if (config.portalUrl && !/localhost|127\.0\.0\.1/i.test(config.portalUrl)) {
    buttons.push(
      new ButtonBuilder()
        .setLabel(config.portalLabel || "Accedi al portale")
        .setStyle(ButtonStyle.Link)
        .setURL(config.portalUrl),
    );
  }
  buttons.push(
    new ButtonBuilder()
      .setLabel("Portale whitelist")
      .setEmoji("📝")
      .setStyle(ButtonStyle.Link)
      .setURL("https://riversiderp.com/whitelist"),
  );
  container.addActionRowComponents(buttonRow(...buttons.slice(0, 5)));

  appendFooter(container, config.footer || brandName());

  return withRetry(
    () =>
      (channel as TextChannel)
        .send({
          ...v2Message(container),
          allowedMentions: { users: [member.id] },
        })
        .then((message) => message.id),
    { label: "messaggio benvenuto" },
  ).catch(async (error) => {
    await writeLog(client, {
      type: "SYSTEM",
      module: "welcome",
      action: "Messaggio di benvenuto non inviato",
      description: `Impossibile inviare il benvenuto nel canale ${config.channelId}: ${
        error instanceof Error ? error.message : String(error)
      }`,
      targetId: member.id,
      targetTag: member.user.tag,
    });
    return null;
  });
}

export async function handleMemberAdd(client: Client, member: GuildMember): Promise<void> {
  // Anagrafica unica: il profilo viene creato anche se il modulo benvenuto è disattivato.
  const memberId = await upsertMemberFromDiscord(member).catch(() => null);
  if (!(await isModuleEnabled("welcome"))) return;
  const config = await getWelcomeConfig();

  if (config.initialRoleIds.length > 0) {
    for (const roleId of config.initialRoleIds) {
      await withRetry(() => member.roles.add(roleId, "Ruolo iniziale"), { label: "ruolo iniziale" }).catch(async (error) => {
        await writeLog(client, {
          type: "SYSTEM",
          module: "welcome",
          action: "Ruolo iniziale non assegnato",
          description: `Impossibile assegnare il ruolo ${roleId} a ${member.user.tag}: ${
            error instanceof Error ? error.message : String(error)
          }`,
          targetId: member.id,
          targetTag: member.user.tag,
        });
      });
    }
  }

  await writeLog(client, {
    type: "USER",
    module: "welcome",
    action: "Ingresso nel server",
    description: `${member.user.tag} è entrato nel server (${(member.guild.memberCount ?? 0).toLocaleString("it-IT")} membri).`,
    targetId: member.id,
    targetTag: member.user.tag,
  });

  if (memberId) {
    await runAutomations(client, "MEMBER_JOIN", { discordId: member.id, memberId, values: { memberId } });
  }

  await deliverWelcomeMessage(client, member);
}

export async function handleMemberRemove(
  client: Client,
  member: GuildMember | PartialGuildMember,
): Promise<void> {
  if (!(await isModuleEnabled("welcome"))) return;
  const config = await getWelcomeConfig();
  await writeLog(client, {
    type: "USER",
    module: "welcome",
    action: "Uscita dal server",
    description: `${member.user?.tag ?? member.id} ha lasciato il server.`,
    targetId: member.id,
    targetTag: member.user?.tag ?? member.id,
  });
  if (!config.enabled || !config.leaveChannelId) return;
  const channel = await member.guild.channels.fetch(config.leaveChannelId).catch(() => null);
  if (!channel?.isTextBased() || channel.isDMBased()) return;
  const container = new ContainerBuilder();
  container.addTextDisplayComponents(text(`**${member.user?.tag ?? member.id}** — ${config.leaveMessage}`));
  appendFooter(container, config.footer || brandName());
  await (channel as TextChannel).send(v2Message(container)).catch(() => null);
}

export async function handleVerifyButton(interaction: ButtonInteraction): Promise<void> {
  // La verifica completa (requisiti, ruoli, profilo, log) è gestita dal modulo dedicato.
  const { handleVerifyButton: verify } = await import("./verification");
  await verify(interaction);
}
