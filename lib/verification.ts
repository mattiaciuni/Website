import "server-only";

import { prisma } from "@/lib/db";
import { config, discordBotConfigured } from "@/lib/config";
import {
  addGuildRole,
  fetchGuildMember,
  type GuildMember,
} from "@/lib/discord";
import { COLORS, adminLink, dispatchEvent, logDiscord, staffEmbed } from "@/lib/notify";
import { syncUserRoles } from "@/lib/auth";

export type VerificationStatus =
  | "UNVERIFIED"
  | "PENDING"
  | "VERIFIED"
  | "FAILED"
  | "UNAUTHORIZED";

export type VerificationResult = {
  status: VerificationStatus;
  message: string;
  roles?: string[];
  member?: boolean;
};

const STATUS_LABEL: Record<string, string> = {
  VERIFIED: "Verificato",
  FAILED: "Verifica fallita",
  UNAUTHORIZED: "Accesso non autorizzato",
  PENDING: "In attesa di verifica",
  UNVERIFIED: "Non verificato",
};

export async function verifyDiscordUser(user: {
  id: string;
  discordId: string;
}): Promise<VerificationResult> {
  await prisma.user.update({
    where: { id: user.id },
    data: { verificationStatus: "PENDING", verificationMessage: "Verifica in corso…" },
  });

  if (!discordBotConfigured) {
    const result: VerificationResult = {
      status: "FAILED",
      message:
        "La verifica automatica non è disponibile: il bot Discord non è configurato. Contatta lo staff.",
    };
    await persist(user.id, result, []);
    return result;
  }

  let member: GuildMember | null = null;
  try {
    member = await fetchGuildMember(user.discordId);
  } catch (error) {
    const result: VerificationResult = {
      status: "FAILED",
      message: "Impossibile contattare Discord in questo momento. Riprova tra poco.",
    };
    await persist(user.id, result, []);
    await logDiscord("verification", "verify", "FAILED", {
      userId: user.id,
      error: error instanceof Error ? error.message : "Errore sconosciuto",
    });
    return result;
  }

  if (!member) {
    const result: VerificationResult = {
      status: "UNAUTHORIZED",
      message: "Non risulti presente nel server Discord di Riverside RP. Entra nel server e riprova.",
      member: false,
    };
    await persist(user.id, result, []);
    return result;
  }

  const roles = member.roles || [];
  const required = config.discord.requiredRoleIds;
  const hasRequired =
    required.length === 0 || required.some((roleId) => roles.includes(roleId));

  if (!hasRequired) {
    const result: VerificationResult = {
      status: "FAILED",
      message:
        "Sei nel server Discord ma non possiedi uno dei ruoli richiesti per la verifica. Contatta lo staff.",
      roles,
      member: true,
    };
    await persist(user.id, result, roles);
    return result;
  }

  const result: VerificationResult = {
    status: "VERIFIED",
    message: "Verifica completata con successo. Benvenuto a Riverside RP!",
    roles,
    member: true,
  };
  await persist(user.id, result, roles);

  try {
    await syncUserRoles(user.id, user.discordId, roles);
  } catch {
    /* non bloccare la verifica */
  }

  if (config.discord.memberRoleId) {
    try {
      await addGuildRole(user.discordId, config.discord.memberRoleId);
    } catch (error) {
      await logDiscord("verification", "assign_member_role", "FAILED", {
        userId: user.id,
        error: error instanceof Error ? error.message : "Errore sconosciuto",
      });
    }
  }

  return result;
}

async function persist(userId: string, result: VerificationResult, roles: string[]) {
  const now = new Date();
  const previous = await prisma.user.findUnique({
    where: { id: userId },
    select: { verificationStatus: true, verifiedAt: true, discordId: true, username: true },
  });

  await prisma.user.update({
    where: { id: userId },
    data: {
      verificationStatus: result.status,
      verificationMessage: result.message,
      lastVerificationAt: now,
      verifiedAt:
        result.status === "VERIFIED" ? previous?.verifiedAt ?? now : previous?.verifiedAt ?? null,
      discordRoles: JSON.stringify(roles),
    },
  });

  if (result.status === "VERIFIED" && previous?.verificationStatus !== "VERIFIED") {
    await dispatchEvent({
      user: { id: userId, discordId: previous?.discordId ?? "" },
      notification: {
        type: "verification",
        title: "Verifica Discord completata",
        body: "Il tuo account è stato verificato. Ora puoi completare il background e richiedere la whitelist.",
        link: "/dashboard",
      },
      staff: {
        channel: "admin",
        event: "user_verified",
        embed: staffEmbed({
          title: "Utente verificato",
          description: `**${previous?.username ?? "Utente"}** (<@${previous?.discordId ?? "0"}>) ha completato la verifica Discord.`,
          color: COLORS.success,
          url: adminLink("/admin/utenti"),
          fields: [
            { name: "Discord ID", value: `\`${previous?.discordId ?? "—"}\``, inline: true },
            { name: "Stato", value: STATUS_LABEL[result.status], inline: true },
          ],
        }),
      },
    }).catch(() => null);
  }
}

export function verificationLabel(status: string) {
  return STATUS_LABEL[status] ?? status;
}
