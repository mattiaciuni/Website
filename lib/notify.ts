import "server-only";

import { prisma } from "@/lib/db";
import { config } from "@/lib/config";
import {
  COLORS,
  sendDirectMessage,
  sendWebhook,
  type DiscordEmbed,
  type DiscordEmbedField,
} from "@/lib/discord";

export type StaffChannel = "admin" | "applications" | "whitelist" | "ems" | "lspd";

const CHANNEL_URLS: Record<StaffChannel, string> = {
  admin: config.webhooks.admin,
  applications: config.webhooks.applications,
  whitelist: config.webhooks.whitelist,
  ems: config.webhooks.ems,
  lspd: config.webhooks.lspd,
};

function baseEmbed(title: string, description: string, color = COLORS.brand, url?: string): DiscordEmbed {
  return {
    title,
    description,
    color,
    url,
    footer: { text: "Riverside RP • Portale Ufficiale" },
    timestamp: new Date().toISOString(),
  };
}

export function staffEmbed(options: {
  title: string;
  description: string;
  fields?: DiscordEmbedField[];
  color?: number;
  url?: string;
  thumbnail?: string;
}): DiscordEmbed {
  const embed = baseEmbed(options.title, options.description, options.color, options.url);
  if (options.fields?.length) embed.fields = options.fields.slice(0, 25);
  if (options.thumbnail) embed.thumbnail = { url: options.thumbnail };
  return embed;
}

export async function logDiscord(
  channel: string,
  event: string,
  status: "SENT" | "FAILED" | "SKIPPED",
  options: { reference?: string; error?: string; userId?: string } = {}
) {
  try {
    await prisma.notificationLog.create({
      data: {
        channel,
        event,
        status,
        reference: options.reference?.slice(0, 200) ?? null,
        error: options.error?.slice(0, 500) ?? null,
        userId: options.userId ?? null,
      },
    });
  } catch {
    /* il logging non deve mai bloccare il flusso */
  }
}

export async function notifyStaff(
  channel: StaffChannel,
  event: string,
  embed: DiscordEmbed,
  reference?: string
) {
  const url = CHANNEL_URLS[channel];
  if (!url) {
    await logDiscord(channel, event, "SKIPPED", { reference, error: "Webhook non configurato" });
    return false;
  }
  try {
    await sendWebhook(url, { embeds: [embed] });
    await logDiscord(channel, event, "SENT", { reference });
    return true;
  } catch (error) {
    await logDiscord(channel, event, "FAILED", {
      reference,
      error: error instanceof Error ? error.message : "Errore sconosciuto",
    });
    return false;
  }
}

export async function sendUserDM(
  userId: string,
  discordId: string,
  embed: DiscordEmbed,
  event: string
) {
  if (!config.discord.botToken) {
    await logDiscord("dm", event, "SKIPPED", { userId, error: "Bot non configurato" });
    return false;
  }
  try {
    await sendDirectMessage(discordId, { embeds: [embed] });
    await logDiscord("dm", event, "SENT", { userId });
    return true;
  } catch (error) {
    await logDiscord("dm", event, "FAILED", {
      userId,
      error: error instanceof Error ? error.message : "Errore sconosciuto",
    });
    return false;
  }
}

export async function createNotification(options: {
  userId: string;
  type: string;
  title: string;
  body: string;
  link?: string;
}) {
  try {
    await prisma.notification.create({
      data: {
        userId: options.userId,
        type: options.type,
        title: options.title,
        body: options.body.slice(0, 2000),
        link: options.link ?? null,
      },
    });
  } catch {
    /* noop */
  }
}

/**
 * Notifica combinata: in-app + DM Discord (opzionale) + embed staff (opzionale).
 */
export async function dispatchEvent(options: {
  user?: { id: string; discordId: string };
  notification?: { type: string; title: string; body: string; link?: string };
  dmEmbed?: DiscordEmbed;
  staff?: { channel: StaffChannel; event: string; embed: DiscordEmbed; reference?: string };
}) {
  const tasks: Promise<unknown>[] = [];

  if (options.user && options.notification) {
    tasks.push(
      createNotification({
        userId: options.user.id,
        type: options.notification.type,
        title: options.notification.title,
        body: options.notification.body,
        link: options.notification.link,
      })
    );
    if (options.dmEmbed) {
      tasks.push(
        sendUserDM(
          options.user.id,
          options.user.discordId,
          options.dmEmbed,
          options.notification.type
        )
      );
    }
  }

  if (options.staff) {
    tasks.push(
      notifyStaff(
        options.staff.channel,
        options.staff.event,
        options.staff.embed,
        options.staff.reference
      )
    );
  }

  await Promise.allSettled(tasks);
}

export function adminLink(path: string) {
  return `${config.appUrl}${path}`;
}

export { baseEmbed, COLORS };
